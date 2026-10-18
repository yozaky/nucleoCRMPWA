import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import {
  categoriaProductoActualizarSchema,
  categoriaProductoCrearSchema,
  categoriaProductoSchema,
  almacenSchema,
  impuestoSchema,
  productoRespuestaSchema,
  unidadMedidaSchema,
} from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';

export const catalogoConsultaSchema = paginacionSchema.extend({ cursor: idSchema.optional() });
export const productosConsultaSchema = catalogoConsultaSchema.extend({
  categoria_id: idSchema.optional(),
  tipo: z.enum(['producto', 'servicio']).optional(),
  activo: z.enum(['true', 'false']).optional(),
});
export const productosListaRespuestaSchema = z.strictObject({
  datos: z.array(productoRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type ProductosConsulta = z.infer<typeof productosConsultaSchema>;
export const unidadesListaRespuestaSchema = z.strictObject({
  datos: z.array(unidadMedidaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const impuestosListaRespuestaSchema = z.strictObject({
  datos: z.array(impuestoSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const categoriasListaRespuestaSchema = z.strictObject({
  datos: z.array(categoriaProductoSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const almacenesListaRespuestaSchema = z.strictObject({
  datos: z.array(almacenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const categoriaProductoActualizarEntradaSchema = categoriaProductoActualizarSchema.refine(
  (entrada) => entrada.nombre !== undefined || entrada.padre_id !== undefined,
  'Indica el nombre o la categoría superior que quieres cambiar.',
);
export const categoriaProductoEliminarSchema = z.strictObject({ version: versionSchema });
export type CatalogoConsulta = z.infer<typeof catalogoConsultaSchema>;
export type CategoriaProductoCrearEntrada = z.infer<typeof categoriaProductoCrearSchema>;
export type CategoriaProductoActualizarEntrada = z.infer<
  typeof categoriaProductoActualizarEntradaSchema
>;
