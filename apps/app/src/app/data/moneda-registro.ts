import {
  monedaNegocioSchema,
  notaVentaCopiaSyncSchema,
  notaVentaSchema,
  pagoCopiaSyncSchema,
  pagoSchema,
} from 'shared';

export const notaVentaGuardadaSchema = notaVentaSchema.or(notaVentaCopiaSyncSchema);
export const pagoGuardadoSchema = pagoSchema.or(pagoCopiaSyncSchema);

/** Las copias anteriores al selector registraban todos los importes en pesos mexicanos. */
export function monedaRegistro(datos: unknown) {
  const valor = datos && typeof datos === 'object' && 'moneda' in datos ? datos.moneda : undefined;
  return monedaNegocioSchema.safeParse(valor).data ?? 'MXN';
}
