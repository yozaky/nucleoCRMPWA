import { expect, it } from 'vitest';
import { z } from 'zod';
import { crearId } from '../formatos.js';
import {
  resultadoSyncSchema,
  syncConsultaSchema,
  syncPullRespuestaSchema,
  syncPushRespuestaSchema,
  syncBootstrapRespuestaSchema,
} from './sync.js';

const referencia = { op_id: crearId(), entidad: 'cliente', entidad_id: crearId() };
const ok = { ...referencia, estado: 'ok', version: 2, datos: { nombre: 'Cliente sintético' } };
const pagina = { cambios: [], cursor: 'checkpoint-sintetico', siguiente_cursor: null };

it('acepta marcas de visibilidad opcionales solo en UTC con microsegundos completos', () => {
  const cambio = { entidad: 'contacto', accion: 'delete', id: crearId(), version: 1, datos: null };
  expect(syncPullRespuestaSchema.safeParse({ ...pagina, cambios: [cambio] }).success).toBe(true);
  expect(
    syncPullRespuestaSchema.parse({
      ...pagina,
      cambios: [{ ...cambio, marca: '2026-10-19T12:00:00.000001Z' }],
    }).cambios[0]?.marca,
  ).toBe('2026-10-19T12:00:00.000001Z');
  for (const marca of [
    '2026-10-19T12:00:00Z',
    '2026-10-19T12:00:00.001Z',
    '2026-10-19T12:00:00.000001+00:00',
    '2026-13-19T12:00:00.000001Z',
    1,
  ])
    expect(
      syncPullRespuestaSchema.safeParse({ ...pagina, cambios: [{ ...cambio, marca }] }).success,
    ).toBe(false);
});

it('valida resultados finales, conflictos con copia oficial y rechazos del plan', () => {
  expect(resultadoSyncSchema.parse(ok)).toEqual(ok);
  expect(resultadoSyncSchema.safeParse({ ...ok, estado: 'duplicada' }).success).toBe(true);
  expect(
    resultadoSyncSchema.safeParse({ ...ok, estado: 'conflicto', code: 'VERSION_CONFLICT' }).success,
  ).toBe(true);
  const limite = {
    ...referencia,
    estado: 'rechazada',
    code: 'LIMITE_DEL_PLAN',
    detail: 'El negocio alcanzó el límite de clientes.',
    limite: 'clientes',
    usado: 30,
    maximo: 30,
  };
  expect(resultadoSyncSchema.parse(limite)).toEqual(limite);
  expect(resultadoSyncSchema.safeParse({ ...limite, maximo: null }).success).toBe(false);
  expect(resultadoSyncSchema.safeParse({ ...limite, usado: undefined }).success).toBe(false);
});

it('excluye errores transitorios o de sesión de los rechazos definitivos de una operación', () => {
  for (const code of [
    'NO_AUTENTICADO',
    'ACTUALIZAR_APP',
    'ERROR_INTERNO',
    'LIMITE_DE_PETICIONES',
    'VERSION_CONFLICT',
  ])
    expect(
      resultadoSyncSchema.safeParse({
        ...referencia,
        estado: 'rechazada',
        code,
        detail: 'Error sintético',
      }).success,
    ).toBe(false);
  expect(
    resultadoSyncSchema.safeParse({
      ...referencia,
      estado: 'rechazada',
      code: 'SIN_PERMISO',
      detail: 'Sin acceso.',
    }).success,
  ).toBe(true);
});

it('no acepta versiones ausentes, conflictos incompletos ni columnas ajenas al sobre', () => {
  expect(resultadoSyncSchema.safeParse({ ...ok, version: undefined }).success).toBe(false);
  expect(resultadoSyncSchema.safeParse({ ...ok, estado: 'conflicto' }).success).toBe(false);
  expect(resultadoSyncSchema.safeParse({ ...ok, empresa_id: crearId() }).success).toBe(false);
  expect(resultadoSyncSchema.safeParse({ ...ok, version: 0 }).success).toBe(false);
});

it('mantiene lotes de hasta 50 respuestas distintas y conserva el orden recibido', () => {
  const resultados = Array.from({ length: 50 }, () => ({ ...ok, op_id: crearId() }));
  expect(syncPushRespuestaSchema.parse({ resultados }).resultados).toEqual(resultados);
  expect(syncPushRespuestaSchema.safeParse({ resultados: [] }).success).toBe(false);
  expect(syncPushRespuestaSchema.safeParse({ resultados: [ok, ok] }).success).toBe(false);
  expect(syncPushRespuestaSchema.safeParse({ resultados: [...resultados, ok] }).success).toBe(
    false,
  );
});

it('reserva la consulta a cursor y límite, sin empresa, búsquedas ni coerciones ambiguas', () => {
  expect(syncConsultaSchema.parse({})).toEqual({ limit: 50 });
  expect(syncConsultaSchema.parse({ limit: '5', cursor: 'opaco' })).toEqual({
    limit: 5,
    cursor: 'opaco',
  });
  for (const consulta of [
    { limit: '51' },
    { limit: 5 },
    { limit: '01' },
    { cursor: '' },
    { cursor: 'x'.repeat(2049) },
    { empresa_id: crearId() },
    { q: 'nombre' },
  ])
    expect(syncConsultaSchema.safeParse(consulta).success).toBe(false);
});

it('solo entrega un checkpoint después de la última página, incluso si no hubo cambios', () => {
  expect(syncPullRespuestaSchema.parse(pagina)).toEqual(pagina);
  expect(
    syncPullRespuestaSchema.safeParse({ ...pagina, cursor: null, siguiente_cursor: 'pagina-2' })
      .success,
  ).toBe(true);
  expect(syncPullRespuestaSchema.safeParse({ ...pagina, cursor: null }).success).toBe(false);
  expect(
    syncPullRespuestaSchema.safeParse({ ...pagina, siguiente_cursor: 'pagina-2' }).success,
  ).toBe(false);
});

it('incluye derechos vigentes en bootstrap y solo acepta las entidades descargables declaradas', () => {
  const id = crearId();
  const limite = { maximo: 30, usado: '0' };
  const suscripcion = {
    suscripcion: {
      id,
      empresa_id: id,
      estado: 'activa',
      periodicidad: 'mensual',
      inicio_en: '2026-10-17T12:00:00Z',
      periodo_actual_fin: null,
      gracia_hasta: null,
      cancelar_al_final: false,
    },
    estado_efectivo: 'activa',
    modo: 'escritura',
    plan: {
      id,
      clave: 'gratis',
      nombre: 'Gratis',
      precio_mensual_mxn: '0.00',
      precio_anual_mxn: '0.00',
    },
    capacidades: ['crm'],
    limites: { usuarios: limite, clientes: limite, productos: limite, archivos_mb: limite },
  };
  const bootstrap = {
    ...pagina,
    suscripcion,
    entidades: ['cliente'],
    cambios: [
      {
        entidad: 'cliente',
        accion: 'upsert',
        id: crearId(),
        version: 1,
        datos: { nombre: 'Cliente sintético' },
      },
    ],
  };
  expect(syncBootstrapRespuestaSchema.safeParse(bootstrap).success).toBe(true);
  expect(
    syncBootstrapRespuestaSchema.safeParse({ ...bootstrap, entidades: ['cliente', 'cliente'] })
      .success,
  ).toBe(false);
  expect(
    syncBootstrapRespuestaSchema.safeParse({ ...bootstrap, entidades: ['producto'] }).success,
  ).toBe(false);
  expect(
    syncBootstrapRespuestaSchema.safeParse({ ...bootstrap, siguiente_cursor: 'invalido' }).success,
  ).toBe(false);
});

it('los contratos nuevos pueden describirse en OpenAPI sin tipos exclusivos del runtime', () => {
  for (const schema of [
    syncConsultaSchema,
    syncPushRespuestaSchema,
    syncPullRespuestaSchema,
    syncBootstrapRespuestaSchema,
  ])
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
});
