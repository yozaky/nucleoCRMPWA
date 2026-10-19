import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { clienteEtiquetaSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const clienteEtiquetasConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  estado: z.enum(['activa', 'retirada']).optional().default('activa'),
});
// null expresa un alta inicial; reactivar requiere la versión de la relación retirada.
export const clienteEtiquetaAsignarEntradaSchema = z.strictObject({
  etiqueta_id: idSchema,
  version: versionSchema.nullable(),
});
export const clienteEtiquetaEliminarEntradaSchema = z.strictObject({ version: versionSchema });
// Las referencias solo se reciben al asignar; reactivar y eliminar usan la identidad persistida.
export const clienteEtiquetaSyncAsignarSchema = z.strictObject({
  cliente_id: idSchema,
  etiqueta_id: idSchema,
});
export const clienteEtiquetaSyncReactivarSchema = z.strictObject({});
export const clienteEtiquetaSyncEliminarSchema = z.strictObject({});
export const clienteEtiquetasListaRespuestaSchema = z.strictObject({
  datos: z.array(clienteEtiquetaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type ClienteEtiquetasConsulta = z.infer<typeof clienteEtiquetasConsultaSchema>;
export type ClienteEtiquetaAsignarEntrada = z.infer<typeof clienteEtiquetaAsignarEntradaSchema>;
