import { z } from 'zod';
import { LIMITES, MAX_OPERACIONES_SYNC } from '../constantes.js';
import { idSchema, jsonObjetoSchema, versionSchema } from './base.js';
import { ENTIDADES_SYNC, paginacionSchema } from './transversales.js';
import { empresaSuscripcionRespuestaSchema } from './planes.js';
import { cambioSyncSchema } from './transversales.js';

export const cursorSyncSchema = z.string().min(1).max(2048);
export const syncConsultaSchema = paginacionSchema
  .pick({ limit: true })
  .extend({ cursor: cursorSyncSchema.optional() });
const referencia = { op_id: idSchema, entidad: z.enum(ENTIDADES_SYNC), entidad_id: idSchema };
const datosFinales = { version: versionSchema, datos: jsonObjetoSchema };
const rechazo = z
  .strictObject({
    ...referencia,
    estado: z.literal('rechazada'),
    code: z.enum([
      'VALIDACION',
      'SIN_PERMISO',
      'NO_ENCONTRADO',
      'CAPACIDAD_NO_DISPONIBLE',
      'LIMITE_DEL_PLAN',
      'ESTADO_INVALIDO',
    ]),
    detail: z.string().trim().min(1).max(2000),
    limite: z.enum(LIMITES).optional(),
    usado: z.int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    maximo: z.int().min(0).max(2_147_483_647).optional(),
  })
  .refine(
    (valor) =>
      valor.code === 'LIMITE_DEL_PLAN'
        ? valor.limite !== undefined && valor.usado !== undefined && valor.maximo !== undefined
        : valor.limite === undefined && valor.usado === undefined && valor.maximo === undefined,
    'Los detalles de cupo corresponden únicamente a LIMITE_DEL_PLAN.',
  );

export const resultadoSyncSchema = z.discriminatedUnion('estado', [
  z.strictObject({ ...referencia, ...datosFinales, estado: z.literal('ok') }),
  z.strictObject({ ...referencia, ...datosFinales, estado: z.literal('duplicada') }),
  z.strictObject({
    ...referencia,
    ...datosFinales,
    estado: z.literal('conflicto'),
    code: z.literal('VERSION_CONFLICT'),
  }),
  rechazo,
]);
export const syncPushRespuestaSchema = z
  .strictObject({
    resultados: z.array(resultadoSyncSchema).min(1).max(MAX_OPERACIONES_SYNC),
  })
  .refine(
    (valor) =>
      new Set(valor.resultados.map((resultado) => resultado.op_id)).size ===
      valor.resultados.length,
    'No repitas resultados de una operación en la respuesta.',
  );

/** Solo completar el checkpoint después de aplicar todas las páginas del intervalo. */
export const syncPullRespuestaSchema = z
  .strictObject({
    cambios: z.array(cambioSyncSchema).max(MAX_OPERACIONES_SYNC),
    cursor: cursorSyncSchema.nullable(),
    siguiente_cursor: cursorSyncSchema.nullable(),
  })
  .refine(
    (valor) => (valor.cursor === null) !== (valor.siguiente_cursor === null),
    'La página debe indicar continuación o un checkpoint final, exclusivamente.',
  );
export const syncBootstrapRespuestaSchema = syncPullRespuestaSchema
  .safeExtend({
    suscripcion: empresaSuscripcionRespuestaSchema,
    entidades: z.array(z.enum(ENTIDADES_SYNC)).max(ENTIDADES_SYNC.length),
  })
  .refine(
    (valor) => new Set(valor.entidades).size === valor.entidades.length,
    'No repitas entidades en la descarga inicial.',
  )
  .refine(
    (valor) => valor.cambios.every((cambio) => valor.entidades.includes(cambio.entidad)),
    'Los cambios deben pertenecer a las entidades de la descarga inicial.',
  );

export type ResultadoSync = z.infer<typeof resultadoSyncSchema>;
export type SyncConsulta = z.infer<typeof syncConsultaSchema>;
export type SyncPushRespuesta = z.infer<typeof syncPushRespuestaSchema>;
export type SyncPullRespuesta = z.infer<typeof syncPullRespuestaSchema>;
export type SyncBootstrapRespuesta = z.infer<typeof syncBootstrapRespuestaSchema>;
