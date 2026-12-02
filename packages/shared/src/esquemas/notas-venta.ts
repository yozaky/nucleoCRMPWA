import { z } from 'zod';
import { ESTADOS_NOTA_VENTA, ESTADOS_COBRO } from '../constantes.js';
import {
  idSchema,
  fechaSchema,
  fechaHoraSchema,
  importeSchema,
  monedaNegocioSchema,
  enteroSchema,
  textoSchema,
  versionSchema,
} from './base.js';
import { paginacionSchema } from './transversales.js';
import { cotizacionPedidoEntradaSchema, pedidoDetalleSchema } from './pedidos.js';
import {
  notaVentaSchema,
  notaVentaPartidaSchema,
  cotizacionPartidaCrearSchema,
  validarDocumento,
} from './ventas.js';
const partidas = z
  .array(
    cotizacionPartidaCrearSchema
      .omit({ id: true })
      .refine((e) => !e.exento || /^0(?:\.0+)?$/.test(e.tasa_impuesto), {
        message: 'Una partida exenta debe tener tasa cero.',
        path: ['tasa_impuesto'],
      }),
  )
  .min(1)
  .max(100);
const campos = {
  cliente_id: idSchema,
  moneda: monedaNegocioSchema.optional(),
  vendedor_id: idSchema.nullable().optional(),
  almacen_id: idSchema.nullable().optional(),
  fecha_emision: fechaSchema,
  condicion_pago: z.enum(['contado', 'credito']),
  notas: textoSchema.nullable().optional(),
  partidas,
};
function comprobar(
  e: { fecha_emision?: string | undefined; partidas?: { orden: number }[] | undefined },
  c: z.RefinementCtx,
) {
  if (e.fecha_emision?.startsWith('0000-'))
    c.addIssue({
      code: 'custom',
      path: ['fecha_emision'],
      message: 'Usa una fecha a partir del año 1.',
    });
  if (e.partidas && new Set(e.partidas.map((p) => p.orden)).size !== e.partidas.length)
    c.addIssue({
      code: 'custom',
      path: ['partidas'],
      message: 'No repitas el orden de las partidas.',
    });
}
export const notaVentaCrearEntradaSchema = z
  .strictObject(campos)
  .superRefine(validarDocumento)
  .superRefine(comprobar);
export const notaVentaActualizarEntradaSchema = z
  .strictObject(campos)
  .partial()
  .extend({ version: versionSchema })
  .superRefine(validarDocumento)
  .superRefine(comprobar)
  .refine(
    (e) => Object.entries(e).some(([k, v]) => k !== 'version' && v !== undefined),
    'Indica al menos un cambio.',
  );
export const notaVentaRespuestaSchema = notaVentaSchema.extend({
  moneda: monedaNegocioSchema,
  notas: textoSchema.nullable(),
  emitida_en: fechaHoraSchema.nullable(),
});
export const notaVentaPartidaRespuestaSchema = notaVentaPartidaSchema.extend({
  orden: enteroSchema,
  exento: z.boolean(),
  pedido_partida_id: idSchema.nullable(),
  cotizacion_partida_id: idSchema.nullable(),
  costo_unitario: importeSchema.nullable().optional(),
});
export const notasVentaConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  cliente_id: idSchema.optional(),
  estado: z.enum(ESTADOS_NOTA_VENTA).optional(),
  estatus_cobro: z.enum(ESTADOS_COBRO).optional(),
});
export const notaVentaResumenSchema = notaVentaRespuestaSchema.extend({
  cliente_nombre: z.string().trim().min(1).max(300),
});
export const notasVentaListaSchema = z.strictObject({
  datos: z.array(notaVentaResumenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const notaVentaDetalleSchema = z.strictObject({
  nota_venta: notaVentaRespuestaSchema,
  cliente_nombre: z.string().trim().min(1).max(300),
  partidas: z.array(notaVentaPartidaRespuestaSchema).max(100),
});
export const claveEmisionSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,127}$/,
    'Usa una clave de emisión de hasta 128 caracteres.',
  );
export const origenNotaEntradaSchema = z.strictObject({
  version: versionSchema,
  condicion_pago: z.enum(['contado', 'credito']),
  almacen_id: idSchema.nullable().optional(),
});
export const cotizacionConversionEntradaSchema = z.discriminatedUnion('destino', [
  cotizacionPedidoEntradaSchema,
  origenNotaEntradaSchema.extend({ destino: z.literal('nota_venta') }),
]);
export const cotizacionConversionRespuestaSchema = z.union([
  pedidoDetalleSchema,
  notaVentaDetalleSchema,
]);
export type OrigenNotaEntrada = z.infer<typeof origenNotaEntradaSchema>;
export const notaVentaCancelarComandoSchema = z.strictObject({
  version: versionSchema,
  motivo_cancelacion: z.string().trim().min(1).max(1000),
});
export type NotaVentaCrearEntrada = z.infer<typeof notaVentaCrearEntradaSchema>;
export type NotaVentaActualizarEntrada = z.infer<typeof notaVentaActualizarEntradaSchema>;
export type NotasVentaConsulta = z.infer<typeof notasVentaConsultaSchema>;
export type NotaVentaDetalle = z.infer<typeof notaVentaDetalleSchema>;
export type NotaVentaResumen = z.infer<typeof notaVentaResumenSchema>;
