import { z } from 'zod';
import { pedidoSchema } from '../esquemas/ventas.js';
import { contactoPdfSchema, partidaPdfSchema, validarImportesPdf } from './datos.js';
import { plantillaVentaPdf, fechaPdf } from './plantilla-venta.js';
export const pedidoPdfEntradaSchema = z
  .strictObject({
    empresa: contactoPdfSchema,
    cliente: contactoPdfSchema.pick({ nombre: true, razon_social: true, rfc: true }),
    pedido: pedidoSchema.pick({
      folio: true,
      estado: true,
      fecha_pedido: true,
      entrega_estimada: true,
      moneda: true,
      subtotal: true,
      impuestos_total: true,
      descuento_total: true,
      total: true,
    }),
    partidas: z.array(partidaPdfSchema).min(1).max(100),
  })
  .superRefine((d, c) =>
    validarImportesPdf({ partidas: d.partidas, documento: d.pedido }, c, 'pedido'),
  );
export type PedidoPdfEntrada = z.infer<typeof pedidoPdfEntradaSchema>;
const estados = {
  borrador: 'Borrador',
  confirmado: 'Confirmado',
  parcial: 'Parcial',
  surtido: 'Surtido',
  cancelado: 'Cancelado',
} as const;
export function plantillaPedidoPdf(entrada: PedidoPdfEntrada, copiaLocal = false) {
  const d = pedidoPdfEntradaSchema.parse(entrada),
    p = d.pedido;
  return plantillaVentaPdf(
    {
      empresa: d.empresa,
      cliente: d.cliente,
      partidas: d.partidas,
      cotizacion: {
        ...p,
        estado: 'borrador',
        fecha_emision: p.fecha_pedido,
        vigencia_hasta: null,
        condiciones: null,
      },
    },
    {
      titulo: 'Pedido',
      estado: estados[p.estado],
      fechaSecundaria: p.entrega_estimada
        ? 'Entrega estimada: ' + fechaPdf(p.entrega_estimada)
        : 'Entrega: sin fecha indicada',
      aviso: copiaLocal
        ? 'Copia guardada en este dispositivo. Sincroniza para comprobar cambios posteriores.' +
          (p.estado === 'cancelado' ? ' Pedido cancelado. No surtir.' : '')
        : p.estado === 'borrador'
          ? 'Borrador. Revisa los datos antes de compartir el pedido.'
          : p.estado === 'cancelado'
            ? 'Pedido cancelado. No surtir.'
            : null,
    },
  );
}
