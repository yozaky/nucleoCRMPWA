import { cotizacionCopiaSyncSchema, type CotizacionDetalle } from 'shared';

export function copiaCotizacionSync(detalle: CotizacionDetalle) {
  return cotizacionCopiaSyncSchema.parse({
    ...detalle.cotizacion,
    cliente_nombre: detalle.cliente_nombre,
    partidas: detalle.partidas,
    nota_venta_id: detalle.nota_venta_id,
  });
}
