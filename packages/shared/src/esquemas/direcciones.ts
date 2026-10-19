import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import {
  direccionActualizarSchema,
  direccionCrearSchema,
  direccionSchema,
} from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const direccionesConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  tipo: direccionSchema.shape.tipo.optional(),
});
// El padre viene de la ruta y se conserva durante toda la vida de la dirección.
export const direccionCrearEntradaSchema = direccionCrearSchema.omit({ cliente_id: true });
export const direccionActualizarEntradaSchema = direccionActualizarSchema
  .omit({ cliente_id: true })
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
    'Indica al menos un dato de la dirección que quieres cambiar.',
  );
export const direccionEliminarEntradaSchema = z.strictObject({ version: versionSchema });
// En sync la versión va en el sobre; el padre se elige solo durante el alta.
export const direccionSyncCrearSchema = direccionCrearSchema;
export const direccionSyncActualizarSchema = direccionActualizarSchema
  .omit({ cliente_id: true, version: true })
  .refine(
    (entrada) => Object.values(entrada).some((valor) => valor !== undefined),
    'Indica al menos un dato de la dirección que quieres cambiar.',
  );
export const direccionSyncEliminarSchema = z.strictObject({});
export type DireccionSyncActualizar = z.infer<typeof direccionSyncActualizarSchema>;
export const direccionesListaRespuestaSchema = z.strictObject({
  datos: z.array(direccionSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type DireccionesConsulta = z.infer<typeof direccionesConsultaSchema>;
export type DireccionCrearEntrada = z.infer<typeof direccionCrearEntradaSchema>;
export type DireccionActualizarEntrada = z.infer<typeof direccionActualizarEntradaSchema>;
