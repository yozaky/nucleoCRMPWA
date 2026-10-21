import { z } from 'zod';
import { ESTADOS_PEDIDO } from '../constantes.js';
import { idSchema, versionSchema } from './base.js';
import { paginacionSchema } from './transversales.js';
import {
  pedidoCrearSchema,
  pedidoActualizarSchema,
  pedidoSchema,
  cotizacionPartidaCrearSchema,
  pedidoPartidaSchema,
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
function comprobar(
  e: {
    fecha_pedido?: string | undefined;
    entrega_estimada?: string | null | undefined;
    partidas?: { orden: number }[] | undefined;
  },
  c: z.RefinementCtx,
) {
  for (const [campo, fecha] of [
    ['fecha_pedido', e.fecha_pedido],
    ['entrega_estimada', e.entrega_estimada],
  ] as const)
    if (fecha?.startsWith('0000-'))
      c.addIssue({
        code: 'custom',
        path: [campo],
        message: 'Usa una fecha válida a partir del año 1.',
      });
  if (e.fecha_pedido && e.entrega_estimada && e.entrega_estimada < e.fecha_pedido)
    c.addIssue({
      code: 'custom',
      path: ['entrega_estimada'],
      message: 'La entrega debe ser igual o posterior a la fecha del pedido.',
    });
  if (e.partidas && new Set(e.partidas.map((p) => p.orden)).size !== e.partidas.length)
    c.addIssue({
      code: 'custom',
      path: ['partidas'],
      message: 'No repitas el orden de las partidas.',
    });
}
// Se reconstruye la forma antes de omitir id para conservar refinamientos explícitos en Zod 4.
export const pedidoCrearEntradaSchema = z
  .strictObject({ ...pedidoCrearSchema.shape, partidas })
  .omit({ id: true })
  .superRefine(validarDocumento)
  .superRefine(comprobar);
export const pedidoActualizarEntradaSchema = z
  .strictObject({ ...pedidoActualizarSchema.shape, partidas: partidas.optional() })
  .superRefine(validarDocumento)
  .superRefine(comprobar)
  .refine(
    (e) => Object.entries(e).some(([k, v]) => k !== 'version' && v !== undefined),
    'Indica al menos un cambio.',
  );
export const pedidosConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  cliente_id: idSchema.optional(),
  estado: z.enum(ESTADOS_PEDIDO).optional(),
});
export const pedidoResumenSchema = pedidoSchema.extend({
  cliente_nombre: z.string().trim().min(1).max(300),
});
export const pedidosListaSchema = z.strictObject({
  datos: z.array(pedidoResumenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const pedidoDetalleSchema = z.strictObject({
  nota_venta_id: idSchema.nullable().default(null),
  pedido: pedidoSchema,
  cliente_nombre: z.string().trim().min(1).max(300),
  partidas: z.array(pedidoPartidaSchema).max(100),
});
export type PedidoCrearEntrada = z.infer<typeof pedidoCrearEntradaSchema>;
export type PedidoActualizarEntrada = z.infer<typeof pedidoActualizarEntradaSchema>;
export type PedidosConsulta = z.infer<typeof pedidosConsultaSchema>;
export type PedidoResumen = z.infer<typeof pedidoResumenSchema>;
export type PedidoDetalle = z.infer<typeof pedidoDetalleSchema>;

export const pedidoCancelarComandoSchema = z.strictObject({
  version: versionSchema,
  motivo: z.string().trim().min(1).max(1000),
});
export const cotizacionPedidoEntradaSchema = z.strictObject({
  version: versionSchema,
  destino: z.literal('pedido'),
});
