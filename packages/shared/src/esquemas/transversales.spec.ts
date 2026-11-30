import { describe, expect, it } from 'vitest';
import {
  bigintSchema,
  cantidadSchema,
  importeSchema,
  porcentajeSchema,
  fechaSchema,
  jsonSchema,
} from './base.js';
import {
  consentimientoCrearSchema,
  exportacionCrearSchema,
  paginacionSchema,
  solicitudArcoCrearSchema,
  solicitudArcoActualizarSchema,
  syncPushEntradaSchema,
  cambioSyncSchema,
  problemDetailsSchema,
  bitacoraConsultaSchema,
  bitacoraListaRespuestaSchema,
} from './transversales.js';

const id = '0199e5b0-0000-7000-8000-000000000001';
const otroId = '0199e5b0-0000-7000-8000-000000000002';

describe('consulta de auditoría', () => {
  it('pagina bigint como texto y valida filtros y fechas sin permitir empresa elegida', () => {
    expect(bitacoraConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(
      bitacoraConsultaSchema.parse({ cursor: '9007199254740993', accion: 'consultar', limit: '2' })
        .cursor,
    ).toBe('9007199254740993');
    for (const entrada of [
      { cursor: '9223372036854775808' },
      { cursor: 12 },
      { cursor: '-1' },
      { empresa_id: id },
      { accion: 'ejecutar_sql' },
      { limit: '51' },
      { desde: '2026-10-16T00:00:00Z', hasta: '2026-10-15T00:00:00Z' },
    ])
      expect(bitacoraConsultaSchema.safeParse(entrada).success).toBe(false);
  });

  it('la salida limita filas y conserva campos comunes sin borrado lógico', () => {
    const fila = {
      id: '9007199254740993',
      empresa_id: id,
      creado_en: '2026-10-16T00:00:00Z',
      actualizado_en: '2026-10-16T00:00:00Z',
      creado_por: id,
      actualizado_por: null,
      version: 1,
      usuario_id: otroId,
      dispositivo_id: null,
      accion: 'cambio_rol',
      entidad_tipo: 'membresia',
      entidad_id: id,
      cambios: { antes: { rol: 'vendedor' }, despues: { rol: 'caja_almacen' } },
      ip_truncada: '192.0.2.0/24',
      request_id: null,
      ocurrio_en: '2026-10-16T00:00:00Z',
    };
    expect(
      bitacoraListaRespuestaSchema.safeParse({ datos: [fila], siguiente_cursor: null }).success,
    ).toBe(true);
    for (const datos of [
      [{ ...fila, eliminado_en: null }],
      [{ ...fila, cambios: [] }],
      Array(51).fill(fila),
    ])
      expect(
        bitacoraListaRespuestaSchema.safeParse({ datos, siguiente_cursor: null }).success,
      ).toBe(false);
  });
});

describe('validadores primitivos', () => {
  it('representa uso superior al rango de un plan sin perder precisión entera', () => {
    const problema = {
      type: 'about:blank',
      title: 'Límite del plan',
      status: 403,
      detail: 'Revisa el uso.',
      code: 'LIMITE_DEL_PLAN',
      limite: 'archivos_mb',
      usado: 3_000_000_001,
      maximo: 50,
    };
    expect(problemDetailsSchema.safeParse(problema).success).toBe(true);
    for (const usado of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1])
      expect(problemDetailsSchema.safeParse({ ...problema, usado }).success).toBe(false);
  });
  it('safeParse rechaza entradas numéricas inválidas sin lanzar excepciones', () => {
    for (const esquema of [bigintSchema, cantidadSchema, porcentajeSchema, importeSchema]) {
      for (const valor of [
        'texto',
        'NaN',
        'Infinity',
        '1e2',
        '0xff',
        '1,00',
        '',
        null,
        1,
        true,
        {},
      ]) {
        expect(() => esquema.safeParse(valor)).not.toThrow();
        expect(esquema.safeParse(valor).success).toBe(false);
      }
    }
  });
  it('respeta escalas, límites y fechas reales', () => {
    expect(bigintSchema.safeParse('9223372036854775807').success).toBe(true);
    expect(bigintSchema.safeParse('9223372036854775808').success).toBe(false);
    expect(cantidadSchema.safeParse('0').success).toBe(false);
    expect(cantidadSchema.safeParse('0.001').success).toBe(true);
    expect(importeSchema.safeParse('0.001').success).toBe(false);
    expect(porcentajeSchema.safeParse('100.0000').success).toBe(true);
    expect(porcentajeSchema.safeParse('100.0001').success).toBe(false);
    expect(fechaSchema.safeParse('2024-02-29').success).toBe(true);
    expect(fechaSchema.safeParse('2025-02-29').success).toBe(false);
  });
  it('rechaza JSON profundo y circular antes de la validación recursiva', () => {
    const profundo: unknown = JSON.parse('['.repeat(2000) + '0' + ']'.repeat(2000));
    const circular: Record<string, unknown> = {};
    circular['hijo'] = circular;
    for (const valor of [profundo, circular, Array(10_001).fill(0)]) {
      expect(() => jsonSchema.safeParse(valor)).not.toThrow();
      expect(jsonSchema.safeParse(valor).success).toBe(false);
    }
    expect(jsonSchema.safeParse({ partidas: [{ cantidad: '1', precio: '0.01' }] }).success).toBe(
      true,
    );
  });
});

describe('privacidad y contratos transversales', () => {
  const consentimiento = {
    cliente_id: id,
    usuario_id: null,
    finalidad: 'comunicaciones',
    otorgado: false,
    aviso_version_id: otroId,
    medio: 'app',
  };
  const solicitud = {
    cliente_id: id,
    usuario_id: null,
    derecho: 'oposicion',
    solicitante: 'Persona sintética',
    contacto: 'persona@ejemplo.invalid',
    descripcion: 'No recibir comunicaciones.',
  };
  it('exige exactamente un titular y rechaza campos del servidor', () => {
    expect(consentimientoCrearSchema.safeParse(consentimiento).success).toBe(true);
    expect(solicitudArcoCrearSchema.safeParse(solicitud).success).toBe(true);
    for (const datos of [
      { cliente_id: null, usuario_id: null },
      { cliente_id: id, usuario_id: otroId },
    ]) {
      expect(consentimientoCrearSchema.safeParse({ ...consentimiento, ...datos }).success).toBe(
        false,
      );
      expect(solicitudArcoCrearSchema.safeParse({ ...solicitud, ...datos }).success).toBe(false);
    }
    expect(
      consentimientoCrearSchema.safeParse({ ...consentimiento, empresa_id: otroId }).success,
    ).toBe(false);
    expect(solicitudArcoCrearSchema.safeParse({ ...solicitud, estado: 'atendida' }).success).toBe(
      false,
    );
  });
  it('requiere resolución al cerrar solicitudes y delimita exportaciones', () => {
    expect(
      solicitudArcoActualizarSchema.safeParse({
        version: 1,
        estado: 'rechazada',
        resolucion: '   ',
      }).success,
    ).toBe(false);
    expect(
      solicitudArcoActualizarSchema.safeParse({ version: 1, estado: 'atendida' }).success,
    ).toBe(false);
    expect(
      solicitudArcoActualizarSchema.safeParse({
        version: 1,
        estado: 'atendida',
        resolucion: 'Solicitud atendida.',
      }).success,
    ).toBe(true);
    expect(exportacionCrearSchema.safeParse({ tipo: 'datos_de_cliente' }).success).toBe(false);
    expect(
      exportacionCrearSchema.safeParse({ tipo: 'datos_de_cliente', cliente_id: id }).success,
    ).toBe(true);
    expect(
      exportacionCrearSchema.safeParse({ tipo: 'empresa_completa', cliente_id: id }).success,
    ).toBe(false);
  });
  it('acepta paginación HTTP explícita sin coerciones permisivas', () => {
    expect(paginacionSchema.parse({})).toEqual({ limit: 50 });
    expect(paginacionSchema.parse({ limit: '25' }).limit).toBe(25);
    for (const limit of ['0', '51', '1e1', '', ' 2', [], 25]) {
      expect(paginacionSchema.safeParse({ limit }).success).toBe(false);
    }
  });
});

describe('lotes de sincronización', () => {
  const operacion = {
    op_id: id,
    tipo: 'cliente.crear',
    entidad: 'cliente',
    entidad_id: otroId,
    base_version: null,
    datos: { nombre: 'Cliente sintético' },
    creada_en: '2026-10-15T15:00:00.000Z',
  };
  it('rechaza operaciones repetidas, lotes grandes y empresa suministrada por el dispositivo', () => {
    expect(
      syncPushEntradaSchema.safeParse({ operaciones: [{ ...operacion, base_version: 0 }] }).success,
    ).toBe(false);
    expect(syncPushEntradaSchema.safeParse({ operaciones: [operacion] }).success).toBe(true);
    expect(syncPushEntradaSchema.safeParse({ operaciones: [operacion, operacion] }).success).toBe(
      false,
    );
    expect(
      syncPushEntradaSchema.safeParse({ operaciones: Array(51).fill(operacion) }).success,
    ).toBe(false);
    expect(
      syncPushEntradaSchema.safeParse({ empresa_id: id, operaciones: [operacion] }).success,
    ).toBe(false);
    expect(
      syncPushEntradaSchema.safeParse({ operaciones: [{ ...operacion, tipo: 'pago.crear' }] })
        .success,
    ).toBe(false);
  });
  it('el vínculo de reintento exige una clave distinta a la original', () => {
    const validar = (reemplaza_op_id: string) =>
      syncPushEntradaSchema.safeParse({ operaciones: [{ ...operacion, reemplaza_op_id }] });
    expect(validar(otroId).success).toBe(true);
    expect(validar(id).success).toBe(false);
  });
  it('exige los datos de una fila al sincronizar una inserción o actualización', () => {
    const cambio = { entidad: 'cliente', id, version: 1 };
    expect(cambioSyncSchema.safeParse({ ...cambio, accion: 'upsert', datos: null }).success).toBe(
      false,
    );
    expect(
      cambioSyncSchema.safeParse({ ...cambio, accion: 'upsert', datos: { nombre: 'Prueba' } })
        .success,
    ).toBe(true);
    expect(cambioSyncSchema.safeParse({ ...cambio, accion: 'delete', datos: null }).success).toBe(
      true,
    );
  });
});
