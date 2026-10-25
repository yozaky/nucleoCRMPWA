import { z } from 'zod';
import {
  idSchema,
  nombreSchema,
  cantidadSchema,
  cantidadCeroSchema,
  cantidadConSignoSchema,
  importeSchema,
  fechaHoraSchema,
} from './base.js';
import { paginacionSchema } from './transversales.js';
import { movimientoInventarioSchema } from './crm-catalogo.js';
const motivoMovimientoSchema = z
  .string()
  .trim()
  .min(3, 'Escribe el motivo del movimiento.')
  .max(500);
const ubicacion = { almacen_id: idSchema, producto_id: idSchema };
export const existenciasConsultaSchema = paginacionSchema.extend({
  almacen_id: idSchema,
  cursor: idSchema.optional(),
  producto_id: idSchema.optional(),
});
export const existenciaRespuestaSchema = z.strictObject({
  empresa_id: idSchema,
  ...ubicacion,
  producto_nombre: nombreSchema,
  sku: z.string().max(100).nullable(),
  cantidad: cantidadConSignoSchema,
  stock_minimo: cantidadCeroSchema.nullable(),
  bajo_minimo: z.boolean(),
  negativa: z.boolean(),
});
export const existenciasListaSchema = z.strictObject({
  datos: z.array(existenciaRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const movimientosConsultaSchema = existenciasConsultaSchema
  .extend({
    desde: fechaHoraSchema.optional(),
    hasta: fechaHoraSchema.optional(),
  })
  .refine(
    (q) => !q.desde || !q.hasta || new Date(q.desde) <= new Date(q.hasta),
    'La fecha inicial debe ser anterior a la final.',
  );
export const movimientoRespuestaSchema = movimientoInventarioSchema
  .omit({ clave_idempotencia: true })
  .extend({ costo_unitario: importeSchema.nullable().optional() });
export const inventarioMovimientoIdSchema = z.strictObject({ id: idSchema });
export const movimientoKardexSchema = movimientoRespuestaSchema.extend({
  existencia_resultante: cantidadConSignoSchema,
});
export const movimientosListaSchema = z.strictObject({
  datos: z.array(movimientoKardexSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const inventarioEntradaSchema = z.strictObject({
  ...ubicacion,
  cantidad: cantidadSchema,
  costo_unitario: importeSchema.nullable().optional().default(null),
  motivo: motivoMovimientoSchema,
});
export const inventarioSalidaSchema = inventarioEntradaSchema.omit({ costo_unitario: true });
export const inventarioMermaSchema = inventarioSalidaSchema;
/** El ajuste fija el conteo físico. El servidor calcula el movimiento con signo bajo bloqueo. */
export const inventarioAjusteSchema = z.strictObject({
  ...ubicacion,
  cantidad_final: cantidadConSignoSchema,
  motivo: motivoMovimientoSchema,
});
export const inventarioReversoSchema = z.strictObject({
  movimiento_id: idSchema,
  motivo: motivoMovimientoSchema,
});
export const inventarioComandoSchema = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('entrada'), entrada: inventarioEntradaSchema }),
  z.strictObject({ tipo: z.literal('salida'), entrada: inventarioSalidaSchema }),
  z.strictObject({ tipo: z.literal('merma'), entrada: inventarioMermaSchema }),
  z.strictObject({ tipo: z.literal('ajuste'), entrada: inventarioAjusteSchema }),
  z.strictObject({ tipo: z.literal('reverso'), entrada: inventarioReversoSchema }),
]);
export const inventarioComprobacionSchema = z.strictObject({
  movimiento: movimientoRespuestaSchema,
  captura_coincide: z.boolean(),
});
export const inventarioComprobarEntradaSchema = z.strictObject({
  comando: inventarioComandoSchema,
});
export type InventarioComando = z.infer<typeof inventarioComandoSchema>;
export type ExistenciasConsulta = z.infer<typeof existenciasConsultaSchema>;
export type MovimientosConsulta = z.infer<typeof movimientosConsultaSchema>;
export type InventarioEntrada = z.infer<typeof inventarioEntradaSchema>;
export type InventarioSalida = z.infer<typeof inventarioSalidaSchema>;
export type InventarioAjuste = z.infer<typeof inventarioAjusteSchema>;
export type InventarioReverso = z.infer<typeof inventarioReversoSchema>;
