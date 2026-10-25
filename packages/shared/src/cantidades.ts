import { Decimal } from 'decimal.js';
import { cantidadConSignoSchema } from './esquemas/base.js';
const DecimalCantidad = Decimal.clone({ precision: 40 });
/** Las cantidades nunca se convierten a number, ni para ordenarlas ni para mostrarlas. */
export function compararCantidades(a: string, b: string): number {
  return new DecimalCantidad(cantidadConSignoSchema.parse(a)).cmp(cantidadConSignoSchema.parse(b));
}
export function formatearCantidad(entrada: string): string {
  const cantidad = new DecimalCantidad(cantidadConSignoSchema.parse(entrada)),
    [entero = '0', fraccion = ''] = cantidad.abs().toFixed(3).split('.'),
    decimales = fraccion.replace(/0+$/, '');
  return (
    (cantidad.isNegative() && !cantidad.isZero() ? '-' : '') +
    new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(BigInt(entero)) +
    (decimales ? '.' + decimales : '')
  );
}
