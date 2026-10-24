import { pedidoCopiaSyncSchema, type PedidoDetalle } from 'shared';

export function copiaPedidoSync(detalle: PedidoDetalle) {
  return pedidoCopiaSyncSchema.parse({
    ...detalle.pedido,
    cliente_nombre: detalle.cliente_nombre,
    partidas: detalle.partidas,
    nota_venta_id: detalle.nota_venta_id,
  });
}
