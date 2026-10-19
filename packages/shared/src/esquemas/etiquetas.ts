import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { etiquetaActualizarSchema, etiquetaCrearSchema, etiquetaSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const etiquetasConsultaSchema = paginacionSchema.extend({ cursor: idSchema.optional() });
export const etiquetaActualizarEntradaSchema = etiquetaActualizarSchema.refine(
  (entrada) =>
    Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
  'Indica al menos un dato de la etiqueta que quieres cambiar.',
);
export const etiquetaEliminarEntradaSchema = z.strictObject({ version: versionSchema });
// En sync la versión pertenece al sobre, nunca a los campos editables.
export const etiquetaSyncCrearSchema = etiquetaCrearSchema;
export const etiquetaSyncActualizarSchema = etiquetaActualizarSchema
  .omit({ version: true })
  .refine(
    (entrada) => Object.values(entrada).some((valor) => valor !== undefined),
    'Indica al menos un dato de la etiqueta que quieres cambiar.',
  );
export const etiquetaSyncEliminarSchema = z.strictObject({});
export type EtiquetaSyncActualizar = z.infer<typeof etiquetaSyncActualizarSchema>;
export const etiquetasListaRespuestaSchema = z.strictObject({
  datos: z.array(etiquetaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type EtiquetasConsulta = z.infer<typeof etiquetasConsultaSchema>;
export type EtiquetaCrearEntrada = z.infer<typeof etiquetaCrearSchema>;
export type EtiquetaActualizarEntrada = z.infer<typeof etiquetaActualizarEntradaSchema>;
