import { describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';
import { ExportacionesController } from './exportaciones.controller.js';
import type { ExportacionesService } from './exportaciones.service.js';

describe('ExportacionesController', () => {
  const exportacionId = '0199ab00-0000-7000-8000-000000000030';

  const mockExportacion = {
    id: exportacionId,
    empresa_id: '0199ab00-0000-7000-8000-000000000001',
    creado_en: '2026-10-29T10:00:00.000Z',
    actualizado_en: '2026-10-29T10:00:00.000Z',
    eliminado_en: null,
    creado_por: '0199ab00-0000-7000-8000-000000000003',
    actualizado_por: '0199ab00-0000-7000-8000-000000000003',
    version: 1,
    tipo: 'clientes' as const,
    estado: 'lista' as const,
    archivo_id: '0199ab00-0000-7000-8000-000000000020',
    solicitada_por: '0199ab00-0000-7000-8000-000000000003',
    expira_en: '2026-11-05T10:00:00.000Z',
  };

  const service = {
    crear: jest.fn<() => Promise<unknown>>().mockResolvedValue(mockExportacion),
    consultar: jest.fn<() => Promise<unknown>>().mockResolvedValue(mockExportacion),
    descargar: jest.fn<() => Promise<unknown>>().mockResolvedValue({
      contenido: Buffer.from('{"test":true}'),
      nombre: 'exportacion.json',
      mime: 'application/json',
    }),
  } as unknown as ExportacionesService;

  const controller = new ExportacionesController(service);

  const mockReq = {
    socket: { remoteAddress: '127.0.0.1' },
    id: '0199ab00-0000-7000-8000-000000000099',
  } as unknown as Request;

  it('delega creación al servicio', async () => {
    const res = await controller.crear({ tipo: 'clientes' }, mockReq);
    expect(service.crear).toHaveBeenCalled();
    expect(res).toEqual(mockExportacion);
  });

  it('delega consulta al servicio', async () => {
    const res = await controller.consultar({ id: exportacionId });
    expect(service.consultar).toHaveBeenCalledWith(exportacionId);
    expect(res).toEqual(mockExportacion);
  });

  it('delega descarga al servicio y devuelve StreamableFile', async () => {
    const streamable = await controller.descargar({ id: exportacionId });
    expect(service.descargar).toHaveBeenCalledWith(exportacionId);
    expect(streamable.getHeaders().type).toBe('application/json');
  });
});
