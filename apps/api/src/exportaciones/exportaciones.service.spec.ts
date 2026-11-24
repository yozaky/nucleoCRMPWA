import { describe, expect, it, jest } from '@jest/globals';
import { ProblemException } from '../common/problem-details.filter.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { StorageService } from '../archivos/storage.service.js';
import type { BitacoraService } from '../common/bitacora.service.js';
import { ExportacionesService } from './exportaciones.service.js';

describe('ExportacionesService', () => {
  const empresaId = '0199ab00-0000-7000-8000-000000000001';
  const usuarioId = '0199ab00-0000-7000-8000-000000000002';
  const membresiaId = '0199ab00-0000-7000-8000-000000000003';
  const clienteId = '0199ab00-0000-7000-8000-000000000010';
  const archivoId = '0199ab00-0000-7000-8000-000000000020';
  const exportacionId = '0199ab00-0000-7000-8000-000000000030';

  const sesion = {
    empresa_id: empresaId,
    usuario_id: usuarioId,
    membresia_id: membresiaId,
    rol: 'dueno' as const,
    permisos: ['datos.exportar'],
  };

  const auditoria = {
    ip_truncada: '127.0.0.0/24',
    request_id: '0199ab00-0000-7000-8000-000000000099',
  };

  function preparar(
    opciones: {
      clienteExiste?: boolean;
      exportacionExiste?: boolean;
      exportacionEstado?: 'pendiente' | 'lista' | 'expirada';
      expirada?: boolean;
      conArchivo?: boolean;
    } = {},
  ) {
    const {
      clienteExiste = true,
      exportacionExiste = true,
      exportacionEstado = 'lista',
      expirada = false,
      conArchivo = true,
    } = opciones;

    const expiraEn = expirada
      ? new Date(Date.now() - 3600_000)
      : new Date(Date.now() + 7 * 24 * 3600_000);

    const archivoMock = {
      id: archivoId,
      empresa_id: empresaId,
      categoria: 'exportacion',
      nombre_original: 'exportacion-clientes-123.json',
      mime: 'application/json',
      tamano_bytes: 1234n,
      sha256: 'a'.repeat(64),
      ruta_storage: 'storage/exportacion-123.json',
    };

    const exportacionMock = {
      id: exportacionId,
      empresa_id: empresaId,
      creado_en: new Date('2026-10-29T10:00:00.000Z'),
      actualizado_en: new Date('2026-10-29T10:00:00.000Z'),
      eliminado_en: null,
      creado_por: membresiaId,
      actualizado_por: membresiaId,
      version: 1,
      tipo: 'clientes',
      estado: exportacionEstado,
      archivo_id: conArchivo ? archivoId : null,
      solicitada_por: membresiaId,
      expira_en: expiraEn,
      archivo: conArchivo ? archivoMock : null,
    };

    const clienteMock = {
      id: clienteId,
      empresa_id: empresaId,
      nombre: 'Cliente de prueba',
      eliminado_en: null,
      contactos: [],
      direcciones: [],
      etiquetas: [],
    };

    const dbMock = {
      cliente: {
        findFirst: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue(clienteExiste ? clienteMock : null),
        findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([clienteMock]),
      },
      consentimiento: {
        findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      },
      cotizacion: {
        findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      },
      pedido: {
        findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      },
      notaVenta: {
        findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      },
      pago: {
        findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      },
      empresa: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: empresaId,
          slug: 'negocio-prueba',
          nombre_comercial: 'Negocio de Prueba',
          razon_social: null,
          rfc: null,
          regimen_fiscal: null,
          zona_horaria: 'America/Mexico_City',
          moneda: 'MXN',
          estado: 'activa',
          creado_en: new Date('2026-01-01T00:00:00.000Z'),
        }),
      },
      almacen: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      categoriaProducto: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      producto: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      existencia: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      movimientoInventario: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      configCobranza: { findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(null) },
      tarea: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      nota: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      oportunidad: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      actividad: { findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([]) },
      archivo: {
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue(archivoMock),
      },
      exportacion: {
        create: jest.fn((args: { data: Record<string, unknown> }) =>
          Promise.resolve({ ...exportacionMock, ...args.data }),
        ),
        findFirst: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue(exportacionExiste ? exportacionMock : null),
        update: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          ...exportacionMock,
          estado: 'expirada',
        }),
      },
    };

    const tenant = {
      sesion,
      db: dbMock,
    } as unknown as TenantContext;

    const storage = {
      guardar: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        clave: 'storage/exportacion-123.json',
        tamano_bytes: 1234n,
        sha256: 'a'.repeat(64),
      }),
      leer: jest.fn<() => Promise<unknown>>().mockResolvedValue(Buffer.from('{"test":true}')),
      eliminar: jest.fn<() => Promise<unknown>>().mockResolvedValue(undefined),
    } as unknown as StorageService;

    const bitacora = {
      registrar: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 'auditoria-1' }),
    } as unknown as BitacoraService;

    const service = new ExportacionesService(tenant, storage, bitacora);

    return { service, tenant, storage, bitacora, dbMock, exportacionMock };
  }

  it('crea exportación de clientes y almacena el archivo generado', async () => {
    const { service, storage, bitacora, dbMock } = preparar();

    const resultado = await service.crear({ tipo: 'clientes' }, auditoria);

    expect(storage.guardar).toHaveBeenCalled();
    expect(dbMock.archivo.create).toHaveBeenCalled();
    expect(dbMock.exportacion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          empresa_id: empresaId,
          tipo: 'clientes',
          estado: 'lista',
        }),
      }),
    );
    expect(bitacora.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: 'exportar',
        entidad_tipo: 'exportacion',
      }),
      auditoria,
    );
    expect(resultado.tipo).toBe('clientes');
    expect(resultado.estado).toBe('lista');
  });

  it('crea exportación de ventas', async () => {
    const { service, dbMock } = preparar();

    const resultado = await service.crear({ tipo: 'ventas' }, auditoria);

    expect(dbMock.cotizacion.findMany).toHaveBeenCalled();
    expect(dbMock.pedido.findMany).toHaveBeenCalled();
    expect(dbMock.notaVenta.findMany).toHaveBeenCalled();
    expect(dbMock.pago.findMany).toHaveBeenCalled();
    expect(resultado.tipo).toBe('ventas');
  });

  it('crea exportación de empresa completa', async () => {
    const { service, dbMock } = preparar();

    const resultado = await service.crear({ tipo: 'empresa_completa' }, auditoria);

    expect(dbMock.empresa.findUnique).toHaveBeenCalled();
    expect(dbMock.almacen.findMany).toHaveBeenCalled();
    expect(dbMock.producto.findMany).toHaveBeenCalled();
    expect(resultado.tipo).toBe('empresa_completa');
  });

  it('rechaza exportación de datos_de_cliente si el cliente no existe', async () => {
    const { service } = preparar({ clienteExiste: false });

    await expect(
      service.crear({ tipo: 'datos_de_cliente', cliente_id: clienteId }, auditoria),
    ).rejects.toThrow(ProblemException);
  });

  it('consulta el estado de una exportación existente', async () => {
    const { service } = preparar();

    const resultado = await service.consultar(exportacionId);
    expect(resultado.id).toBe(exportacionId);
    expect(resultado.estado).toBe('lista');
  });

  it('responde 404 al consultar exportación inexistente', async () => {
    const { service } = preparar({ exportacionExiste: false });

    await expect(service.consultar(exportacionId)).rejects.toThrow(ProblemException);
  });

  it('descarga el archivo de una exportación lista', async () => {
    const { service, storage } = preparar();

    const descarga = await service.descargar(exportacionId);

    expect(storage.leer).toHaveBeenCalled();
    expect(descarga.nombre).toBe('exportacion-clientes-123.json');
    expect(descarga.mime).toBe('application/json');
  });

  it('rechaza descarga de exportación expirada con 409 ESTADO_INVALIDO', async () => {
    const { service } = preparar({ expirada: true });

    await expect(service.descargar(exportacionId)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('rechaza descarga de exportación pendiente o sin archivo con 409 ESTADO_INVALIDO', async () => {
    const { service } = preparar({ exportacionEstado: 'pendiente', conArchivo: false });

    await expect(service.descargar(exportacionId)).rejects.toMatchObject({
      status: 409,
    });
  });
});
