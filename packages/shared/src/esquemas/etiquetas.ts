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
export const etiquetasListaRespuestaSchema = z.strictObject({
  datos: z.array(etiquetaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type EtiquetasConsulta = z.infer<typeof etiquetasConsultaSchema>;
export type EtiquetaCrearEntrada = z.infer<typeof etiquetaCrearSchema>;
export type EtiquetaActualizarEntrada = z.infer<typeof etiquetaActualizarEntradaSchema>;
