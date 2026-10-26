import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import type { ColaJobsService } from '../jobs/cola-jobs.service.js';
import type { DespacharPushService } from './despachar-push.service.js';
import type { EntregarAvisosService } from './entregar-avisos.service.js';
import { NotificacionesWorker } from './notificaciones.worker.js';
function preparar() {
  jest.useFakeTimers();
  let manejar: (filas: Array<{ data: unknown }>) => Promise<void> = async () => undefined;
  const work = jest.fn(async (_n: string, _o: object, h: typeof manejar) => {
    manejar = h;
    return 'consumidor';
  });
  const obtener = jest
    .fn<(s?: boolean) => Promise<PgBoss>>()
    .mockResolvedValue({ work } as unknown as PgBoss);
  const despachar = jest.fn<() => Promise<number>>().mockResolvedValue(0),
    procesar = jest.fn<(id: string) => Promise<number>>().mockResolvedValue(1);
  const worker = new NotificacionesWorker(
    { obtener } as unknown as ColaJobsService,
    { despachar } as unknown as DespacharPushService,
    { procesar } as unknown as EntregarAvisosService,
  );
  return { worker, obtener, despachar, procesar, manejar: (data: unknown) => manejar([{ data }]) };
}
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});
describe('worker de notificaciones', () => {
  it('despacha al iniciar y cada minuto y limpia el temporizador', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    expect(p.obtener).toHaveBeenCalledWith(true);
    expect(p.despachar).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    await p.worker.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('valida trabajos y oculta errores del transporte', async () => {
    const p = preparar();
    await p.worker.onModuleInit();
    await p.manejar({ empresa_id: 'invalida' });
    expect(p.procesar).not.toHaveBeenCalled();
    p.procesar.mockRejectedValue(new Error('Secreto sintético'));
    await expect(p.manejar({ empresa_id: '0192b2b3-0000-7000-8000-000000000001' })).rejects.toThrow(
      'No se pudieron procesar los avisos. Se reintentará.',
    );
    await p.worker.onModuleDestroy();
  });
  it('un error de agenda no publica datos y vuelve a intentar', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
      p = preparar();
    p.despachar.mockRejectedValueOnce(new Error('Secreto sintético'));
    await p.worker.onModuleInit();
    await jest.advanceTimersByTimeAsync(60000);
    expect(p.despachar).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith('No se pudieron programar los avisos. Se reintentará.');
    await p.worker.onModuleDestroy();
  });
});
