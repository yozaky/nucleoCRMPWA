import { Decimal } from 'decimal.js';
import { cantidadCeroSchema } from './esquemas/base.js';
const DecimalSurtido = Decimal.clone({ precision: 40 });
/** Resta milésimas sin convertir cantidades a coma flotante. */
export function cantidadPendientePedido(cantidad: string, surtida: string): string {
  const pendiente = new DecimalSurtido(cantidadCeroSchema.parse(cantidad)).minus(
    cantidadCeroSchema.parse(surtida),
  );
  if (pendiente.lt(0)) throw new Error('La cantidad surtida supera la cantidad del pedido.');
  return pendiente.toFixed(3);
}
