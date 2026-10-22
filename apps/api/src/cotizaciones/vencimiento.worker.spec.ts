import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import type { ColaJobsService } from '../jobs/cola-jobs.service.js';
import type { DespacharVencimientosService } from './despachar-vencimientos.service.js';
import type { VencerCotizacionesService } from './vencer-cotizaciones.service.js';
import { VencimientoWorker } from './vencimiento.worker.js';

const entrada = { empresa_id: '0192b2b3-0000-7000-8000-000000000002' };
function preparar() {
  jest.useFakeTimers();
  const errores = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  let manejar: (trabajos: Array<{ data: unknown }>) => Promise<void> = async () => {
    throw new Error('No se registró el consumidor.');
  };
  const work = jest.fn(async (_nombre: string, _opciones: object, handler: typeof manejar) => {
    manejar = handler;
    return 'consumidor-sintetico';
  });
  const send = jest
    .fn<(...args: unknown[]) => Promise<string | null>>()
    .mockResolvedValue('trabajo-sintetico');
  const obtener = jest
    .fn<(supervisar?: boolean) => Promise<PgBoss>>()
    .mockResolvedValue({ work, send } as unknown as PgBoss);
  const despachar = jest.fn<() => Promise<number>>().mockResolvedValue(0);
  const procesar = jest.fn<(dato: unknown) => Promise<number>>().mockResolvedValue(0);
  const worker = new VencimientoWorker(
    { obtener } as unknown as ColaJobsService,
    { despachar } as unknown as DespacharVencimientosService,
    { procesar } as unknown as VencerCotizacionesService,
  );
  return {
    worker,
    obtener,
    despachar,
    procesar,
    send,
    errores,
    manejar: (data: unknown) => manejar([{ data }]),
  };
}
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('recuperación y ciclo del worker de vencimiento', () => {
  it('revisa al arrancar, reintenta cada minuto y cancela el temporizador al cerrar', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    expect(p.obtener).toHaveBeenCalledWith(true);
    expect(p.despachar).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    await p.worker.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('un fallo del despacho queda registrado sin datos internos y vuelve a intentarse', async () => {
    const p = preparar();
    p.despachar.mockRejectedValueOnce(new Error('Secreto sintético de conexión.'));
    await p.worker.onModuleInit();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    expect(p.errores).toHaveBeenCalledWith(
      'No se pudo iniciar la revisión diaria de cotizaciones. Se reintentará.',
    );
    await p.worker.onModuleDestroy();
  });

  it('cerrar espera una revisión activa y no inicia otro ciclo', async () => {
    const p = preparar();
    let terminar: (() => void) | undefined;
    p.despachar.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          terminar = () => resolve(0);
        }),
    );
    await p.worker.onModuleInit();
    let cerrado = false;
    const cierre = p.worker.onModuleDestroy().then(() => {
      cerrado = true;
    });
    await Promise.resolve();
    expect(cerrado).toBe(false);
    terminar?.();
    await cierre;
    expect(cerrado).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('un trabajo con identidad o fecha añadida no llega al servicio de negocio', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    for (const dato of [
      null,
      {},
      { ...entrada, rol: 'dueno' },
      { ...entrada, fecha: '2099-01-01' },
    ])
      await p.manejar(dato);
    expect(p.procesar).not.toHaveBeenCalled();
    await p.worker.onModuleDestroy();
  });

  it('continúa lotes confirmados y termina al alcanzar un lote parcial', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    p.procesar.mockResolvedValueOnce(200).mockResolvedValueOnce(200).mockResolvedValueOnce(7);
    await p.manejar(entrada);
    expect(p.procesar).toHaveBeenCalledTimes(3);
    expect(p.send).not.toHaveBeenCalled();
    await p.worker.onModuleDestroy();
  });

  it('un lote grande publica una continuación durable antes de completar el trabajo', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    p.procesar.mockResolvedValue(200);
    await p.manejar(entrada);
    expect(p.procesar).toHaveBeenCalledTimes(10);
    expect(p.send).toHaveBeenCalledWith('cotizaciones_vencer', entrada);
    await p.worker.onModuleDestroy();
  });

  it('si no se confirma la continuación, pg-boss recibe un error seguro para reintentar', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    p.procesar.mockResolvedValue(200);
    p.send.mockResolvedValue(null);
    await expect(p.manejar(entrada)).rejects.toThrow(
      'No se pudo revisar la vigencia de las cotizaciones. El trabajo se reintentará.',
    );
    await p.worker.onModuleDestroy();
  });

  it('un procesamiento lento deja una continuación antes de agotar el vencimiento del trabajo', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    p.procesar.mockImplementation(async () => {
      jest.setSystemTime(Date.now() + 20_000);
      return 200;
    });
    await p.manejar(entrada);
    expect(p.procesar).toHaveBeenCalledTimes(3);
    expect(p.send).toHaveBeenCalledWith('cotizaciones_vencer', entrada);
    await p.worker.onModuleDestroy();
  });

  it('los errores SQL no llegan al resultado serializado por pg-boss', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    p.procesar.mockRejectedValue(new Error('SQL privado con correo sintético.'));
    await expect(p.manejar(entrada)).rejects.toThrow(
      'No se pudo revisar la vigencia de las cotizaciones. El trabajo se reintentará.',
    );
    await p.worker.onModuleDestroy();
  });
});
