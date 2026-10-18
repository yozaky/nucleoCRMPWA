import { z } from 'zod';
import { idSchema } from './base.js';
import { impuestoSchema, unidadMedidaSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const catalogoConsultaSchema = paginacionSchema.extend({ cursor: idSchema.optional() });
export const unidadesListaRespuestaSchema = z.strictObject({
  datos: z.array(unidadMedidaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const impuestosListaRespuestaSchema = z.strictObject({
  datos: z.array(impuestoSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type CatalogoConsulta = z.infer<typeof catalogoConsultaSchema>;
