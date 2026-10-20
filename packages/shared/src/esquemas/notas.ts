import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { notaActualizarSchema, notaCrearSchema, notaSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const notasConsultaSchema = paginacionSchema.extend({ cursor: idSchema.optional() });
// El cliente viene de la ruta y el autor de la sesión; ninguno se recibe del cuerpo.
export const notaCrearEntradaSchema = notaCrearSchema.omit({ cliente_id: true });
export const notaActualizarEntradaSchema = notaActualizarSchema
  .omit({ cliente_id: true })
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
    'Indica al menos un dato de la nota que quieres cambiar.',
  );
export const notaEliminarEntradaSchema = z.strictObject({ version: versionSchema });
export const notaRespuestaSchema = notaSchema;
export const notasListaRespuestaSchema = z.strictObject({
  datos: z.array(notaRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type NotasConsulta = z.infer<typeof notasConsultaSchema>;
export type NotaCrearEntrada = z.infer<typeof notaCrearEntradaSchema>;
export type NotaActualizarEntrada = z.infer<typeof notaActualizarEntradaSchema>;
