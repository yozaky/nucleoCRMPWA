import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import type { ColaJobsService } from '../jobs/cola-jobs.service.js';
import type { DespacharInventarioService } from './despachar-inventario.service.js';
import type { VerificarInventarioService } from './verificar-inventario.service.js';
import type { ResultadoVerificacionInventario } from './inventario-verificacion-contrato.js';
import { InventarioWorker } from './inventario.worker.js';
const empresa_id = '0192b2b3-0000-7000-8000-000000000001';
const cursor = '0192b2b3-0000-7000-8000-000000000002';
function preparar() {
  jest.useFakeTimers();
  const errores = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  let manejar: (trabajos: Array<{ data: unknown }>) => Promise<void> = async () => {
    throw new Error('Sin consumidor.');
  };
  const work = jest.fn(async (_nombre: string, _opciones: object, handler: typeof manejar) => {
    manejar = handler;
    return 'consumidor';
  });
  const send = jest
    .fn<(...args: unknown[]) => Promise<string | null>>()
    .mockResolvedValue('trabajo');
  const obtener = jest
    .fn<(supervisar?: boolean) => Promise<PgBoss>>()
    .mockResolvedValue({ work, send } as unknown as PgBoss);
  const despachar = jest.fn<() => Promise<number>>().mockResolvedValue(0);
  const procesar = jest
    .fn<(entrada: unknown) => Promise<ResultadoVerificacionInventario>>()
    .mockResolvedValue({ productos: 1, diferencias: 0, cursor: null });
  const worker = new InventarioWorker(
    { obtener } as unknown as ColaJobsService,
    { despachar } as unknown as DespacharInventarioService,
    { procesar } as unknown as VerificarInventarioService,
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
describe('worker nocturno de inventario', () => {
  it('revisa al arrancar y cada minuto, sin dejar temporizadores al cerrar', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    expect(p.obtener).toHaveBeenCalledWith(true);
    expect(p.despachar).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    await p.worker.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('un fallo del despacho se registra sin datos y se vuelve a intentar', async () => {
    const p = preparar();
    p.despachar.mockRejectedValueOnce(new Error('Secreto sintético.'));
    await p.worker.onModuleInit();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    expect(p.errores).toHaveBeenCalledWith(
      'No se pudo programar la revisión nocturna de inventario. Se reintentará.',
    );
    await p.worker.onModuleDestroy();
  });
  it('rechaza identidades o relojes añadidos al trabajo', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    for (const data of [
      null,
      {},
      { empresa_id, usuario_id: cursor },
      { empresa_id, fecha: '2026-01-01' },
      { empresa_id, cursor: '' },
    ])
      await p.manejar(data);
    expect(p.procesar).not.toHaveBeenCalled();
    await p.worker.onModuleDestroy();
  });
  it('publica una continuación después de diez lotes y conserva el cursor', async () => {
    const p = preparar();
    p.procesar.mockResolvedValue({ productos: 100, diferencias: 0, cursor });
    await p.worker.onModuleInit();
    await p.manejar({ empresa_id });
    expect(p.procesar).toHaveBeenCalledTimes(10);
    expect(p.procesar).toHaveBeenLastCalledWith({ empresa_id, cursor });
    expect(p.send).toHaveBeenCalledWith('inventario_verificar', { empresa_id, cursor });
    await p.worker.onModuleDestroy();
  });
  it('cede al alcanzar sesenta segundos y reintenta con un error sin datos internos', async () => {
    const p = preparar();
    p.procesar.mockImplementation(async () => {
      jest.setSystemTime(Date.now() + 61_000);
      return { productos: 100, diferencias: 1, cursor };
    });
    p.send.mockResolvedValueOnce(null);
    await p.worker.onModuleInit();
    await expect(p.manejar({ empresa_id })).rejects.toThrow(
      'No se pudieron verificar las existencias. El trabajo se reintentará.',
    );
    expect(p.procesar).toHaveBeenCalledTimes(1);
    await p.worker.onModuleDestroy();
  });
  it('no persiste el error original del servicio en pg-boss', async () => {
    const p = preparar();
    p.procesar.mockRejectedValueOnce(new Error('Secreto sintético.'));
    await p.worker.onModuleInit();
    await expect(p.manejar({ empresa_id })).rejects.toThrow(
      'No se pudieron verificar las existencias. El trabajo se reintentará.',
    );
    await p.worker.onModuleDestroy();
  });
  it('espera la revisión activa al cerrar y no programa otro ciclo', async () => {
    const p = preparar();
    let terminar: (() => void) | undefined;
    p.despachar.mockImplementation(
      () =>
        new Promise((resolve) => {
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
});
