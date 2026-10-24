import { pedidoSchema, pedidoPartidaSchema } from 'shared';
import type { Pedido, PedidoPartida } from '../generated/prisma/client.js';
export function datosPedido(f: Pedido) {
  const publicos: Partial<Pedido> = { ...f };
  delete publicos.revision_alcance;
  return pedidoSchema.parse({
    ...publicos,
    cancelado_en: f.cancelado_en?.toISOString() ?? null,
    fecha_pedido: f.fecha_pedido.toISOString().slice(0, 10),
    entrega_estimada: f.entrega_estimada?.toISOString().slice(0, 10) ?? null,
    subtotal: f.subtotal.toFixed(2),
    descuento_total: f.descuento_total.toFixed(2),
    impuestos_total: f.impuestos_total.toFixed(2),
    total: f.total.toFixed(2),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
  });
}
export function datosPedidoPartida(f: PedidoPartida) {
  return pedidoPartidaSchema.parse({
    ...f,
    cantidad: f.cantidad.toFixed(3),
    cantidad_surtida: f.cantidad_surtida.toFixed(3),
    precio_unitario: f.precio_unitario.toFixed(2),
    descuento_pct: f.descuento_pct.toFixed(4),
    tasa_impuesto: f.tasa_impuesto.toFixed(4),
    importe: f.importe.toFixed(2),
    impuesto_monto: f.impuesto_monto.toFixed(2),
    total_partida: f.total_partida.toFixed(2),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
  });
}
