import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { PrismaService } from '../common/prisma.js';
import type { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { DespacharVencimientosService } from './despachar-vencimientos.service.js';

const empresas = [
  '0192b2b3-0000-7000-8000-000000000001',
  '0192b2b3-0000-7000-8000-000000000002',
  '0192b2b3-0000-7000-8000-000000000003',
];
afterEach(() => {
  jest.restoreAllMocks();
});
describe('aislamiento de fallos del despacho', () => {
  it('una empresa con error queda pendiente y permite publicar las siguientes', async () => {
    const consulta = jest
      .fn<(...args: unknown[]) => Promise<Array<{ empresa_id: string }>>>()
      .mockResolvedValue(empresas.map((empresa_id) => ({ empresa_id })));
    const prisma = { cliente: { $queryRaw: consulta } } as unknown as PrismaService;
    const servicio = new DespacharVencimientosService(prisma, {} as ColaJobsService);
    const publicar = jest
      .spyOn(servicio, 'publicar')
      .mockRejectedValueOnce(new Error('Dato sintético privado.'))
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const errores = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(await servicio.despachar()).toBe(1);
    expect(publicar.mock.calls.map(([empresa]) => empresa)).toEqual(empresas);
    expect(errores).toHaveBeenCalledWith(
      'No se pudo programar una revisión de cotizaciones. Se reintentará.',
    );
  });
  it('un reloj inválido no abre una consulta ni publica trabajos', async () => {
    const consulta = jest.fn<() => Promise<never[]>>().mockResolvedValue([]);
    const prisma = { cliente: { $queryRaw: consulta } } as unknown as PrismaService;
    const servicio = new DespacharVencimientosService(prisma, {} as ColaJobsService);
    await expect(servicio.despachar(new Date('invalida'))).rejects.toThrow(
      'El reloj de revisión no es válido.',
    );
    expect(consulta).not.toHaveBeenCalled();
  });
});
