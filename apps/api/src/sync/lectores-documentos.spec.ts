import { Logger } from '@nestjs/common';
import { crearId } from 'shared';
import { z } from 'zod';
import type { TenantContext } from '../common/tenant-context.js';
import { copiarDocumentosSync, type ReferenciaDocumentoSync } from './copias-lectura-sync.js';

function fila(cliente_id = crearId()): ReferenciaDocumentoSync {
  return {
    id: crearId(),
    cliente_id,
    version: 1,
    marca: '2026-11-10T19:16:11.265371Z',
    retirada: false,
  };
}

function preparar(filas: ReferenciaDocumentoSync[], actuales = filas.filter((f) => !f.retirada)) {
  const query = jest
    .fn()
    .mockResolvedValueOnce([...new Set(actuales.map((f) => f.cliente_id))].map((id) => ({ id })))
    .mockResolvedValueOnce(actuales);
  const cargar = jest.fn(async () => [...actuales].reverse());
  const logger = new Logger('Copias de prueba');
  const log = jest.spyOn(logger, 'error').mockImplementation(() => {});
  const descargar = (proyectar: (f: ReferenciaDocumentoSync) => unknown) =>
    copiarDocumentosSync({
      tenant: {
        sesion: { empresa_id: crearId(), membresia_id: crearId() },
        db: { $queryRaw: query },
      } as unknown as TenantContext,
      entidad: 'cotizacion',
      filas,
      clientesPropios: true,
      documentosPropios: true,
      cargar,
      documento: (partida) => partida.id,
      proyectar,
      logger,
    });
  return { descargar, query, cargar, log };
}

describe('copias de documentos por lote', () => {
  it('bloquea una sola vez los padres y cabeceras y conserva el orden del cursor', async () => {
    const primera = fila();
    const segunda = fila(primera.cliente_id);
    const baja = { ...fila(), retirada: true };
    const { descargar, query, cargar } = preparar([primera, baja, segunda]);
    const cambios = await descargar((f) => ({ id: f.id }));
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]?.[2]).toEqual([primera.cliente_id]);
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(cargar).toHaveBeenCalledWith([primera.id, segunda.id]);
    expect(cambios.map((f) => [f.cambio?.id, f.cambio?.accion])).toEqual([
      [primera.id, 'upsert'],
      [baja.id, 'delete'],
      [segunda.id, 'upsert'],
    ]);
  });

  it('conserva la posición de una copia inválida y registra la regla sin el valor', async () => {
    const primera = fila();
    const segunda = fila();
    const { descargar, log } = preparar([primera, segunda]);
    const cambios = await descargar((f) =>
      f.id === primera.id ? z.literal('Válido').parse('Dato privado sintético') : { id: f.id },
    );
    expect(cambios[0]).toEqual({ marca: primera.marca, cambio: null, id: primera.id });
    expect(cambios[1]?.cambio?.id).toBe(segunda.id);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(primera.id));
    expect(log.mock.calls[0]?.[0]).not.toContain('Dato privado');
  });

  it('devuelve 409 si cambió la versión o la identidad del cliente antes de copiar', async () => {
    const documento = fila();
    const primera = preparar([documento], [{ ...documento, version: 2 }]);
    await expect(primera.descargar(() => ({}))).rejects.toMatchObject({ status: 409 });
    expect(primera.cargar).not.toHaveBeenCalled();

    const segunda = preparar([documento], []);
    await expect(segunda.descargar(() => ({}))).rejects.toMatchObject({ status: 409 });
    expect(segunda.cargar).not.toHaveBeenCalled();
  });

  it('devuelve una marca de retiro sin consultar ni bloquear registros', async () => {
    const documento = { ...fila(), retirada: true };
    const { descargar, cargar, query } = preparar([documento]);
    const cambios = await descargar(() => ({}));
    expect(cambios[0]?.cambio).toMatchObject({ id: documento.id, accion: 'delete', datos: null });
    expect(cargar).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});
