import { Decimal } from 'decimal.js';

const DecimalDinero = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const MAXIMO_IMPORTE = new DecimalDinero('999999999999.99');
const MAXIMO_CANTIDAD = new DecimalDinero('99999999999.999');

export interface PartidaEntrada {
  readonly cantidad: string;
  readonly precio_unitario: string;
  readonly precio_incluye_iva: boolean;
  readonly descuento_pct: string;
  readonly tasa_impuesto: string;
  readonly exento?: boolean | undefined;
}

export interface PartidaCalculada extends PartidaEntrada {
  readonly exento: boolean;
  readonly importe: string;
  readonly impuesto_monto: string;
  readonly total_partida: string;
  readonly descuento_monto: string;
}

export interface TotalesDocumento {
  readonly subtotal: string;
  readonly impuestos_total: string;
  readonly total: string;
  readonly descuento_total: string;
}

/** Recibe únicamente decimales ordinarios; no convierte números ni redondea entradas. */
function leerDecimal(
  valor: string,
  campo: string,
  escala: number,
  maximo: Decimal,
  permiteCero = true,
): Decimal {
  const patron = new RegExp(`^(?:0|[1-9]\\d*)(?:\\.\\d{1,${escala}})?$`);
  if (typeof valor !== 'string' || valor.length > 20 || !patron.test(valor)) {
    throw new RangeError(`${campo} debe ser texto decimal con hasta ${escala} decimales.`);
  }
  const decimal = new DecimalDinero(valor);
  if (decimal.greaterThan(maximo) || (!permiteCero && decimal.isZero())) {
    throw new RangeError(`${campo} está fuera del rango permitido.`);
  }
  return decimal;
}

/** Todos los resultados persistidos deben caber en NUMERIC(14,2). */
function importeComoTexto(valor: Decimal, campo: string): string {
  if (!valor.isFinite() || valor.isNegative() || valor.greaterThan(MAXIMO_IMPORTE)) {
    throw new RangeError(`${campo} excede el rango de NUMERIC(14,2).`);
  }
  return valor.toFixed(2, Decimal.ROUND_HALF_UP);
}

/**
 * Recalcula desde cantidad, precio y tasa; devuelve importes con dos decimales.
 * Exento conserva su significado fiscal aunque use la misma tasa cero.
 */
export function calcularPartida(entrada: PartidaEntrada): PartidaCalculada {
  if (entrada === null || typeof entrada !== 'object') {
    throw new TypeError('La partida debe ser un objeto.');
  }
  if (typeof entrada.precio_incluye_iva !== 'boolean') {
    throw new TypeError('precio_incluye_iva debe ser verdadero o falso.');
  }
  if (entrada.exento !== undefined && typeof entrada.exento !== 'boolean') {
    throw new TypeError('exento debe ser verdadero o falso.');
  }
  const cantidad = leerDecimal(entrada.cantidad, 'cantidad', 3, MAXIMO_CANTIDAD, false);
  const precio = leerDecimal(entrada.precio_unitario, 'precio_unitario', 2, MAXIMO_IMPORTE);
  const descuento = leerDecimal(
    entrada.descuento_pct,
    'descuento_pct',
    4,
    new DecimalDinero('100'),
  );
  const tasa = leerDecimal(entrada.tasa_impuesto, 'tasa_impuesto', 4, new DecimalDinero('99.9999'));
  if (!['0', '0.08', '0.16'].some((permitida) => tasa.equals(permitida))) {
    throw new RangeError('tasa_impuesto debe ser 0, 0.08 o 0.16.');
  }
  if (entrada.exento && !tasa.isZero()) {
    throw new RangeError('Una partida exenta debe tener tasa_impuesto igual a cero.');
  }

  const base = cantidad.times(precio);
  const proporcionDescuento = descuento.dividedBy('100');
  const monto = base
    .times(new DecimalDinero('1').minus(proporcionDescuento))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const descuentoMonto = base.times(proporcionDescuento).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const importe = entrada.precio_incluye_iva
    ? monto.dividedBy(tasa.plus('1')).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : monto;
  const impuesto = entrada.precio_incluye_iva
    ? monto.minus(importe)
    : importe.times(tasa).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const total = entrada.precio_incluye_iva ? monto : importe.plus(impuesto);

  return {
    cantidad: cantidad.toFixed(3),
    precio_unitario: precio.toFixed(2),
    precio_incluye_iva: entrada.precio_incluye_iva,
    descuento_pct: descuento.toFixed(4),
    tasa_impuesto: tasa.toFixed(4),
    exento: entrada.exento ?? false,
    importe: importeComoTexto(importe, 'importe'),
    impuesto_monto: importeComoTexto(impuesto, 'impuesto_monto'),
    total_partida: importeComoTexto(total, 'total_partida'),
    descuento_monto: importeComoTexto(descuentoMonto, 'descuento_monto'),
  };
}

/** Suma partidas ya redondeadas y recalcula cualquier importe recibido del cliente. */
export function calcularTotales(partidas: readonly PartidaEntrada[]): TotalesDocumento {
  if (!Array.isArray(partidas)) throw new TypeError('Las partidas deben ser una lista.');
  let subtotal = new DecimalDinero('0');
  let impuestos = new DecimalDinero('0');
  let total = new DecimalDinero('0');
  let descuento = new DecimalDinero('0');
  for (const entrada of partidas) {
    const partida = calcularPartida(entrada);
    subtotal = subtotal.plus(partida.importe);
    impuestos = impuestos.plus(partida.impuesto_monto);
    total = total.plus(partida.total_partida);
    descuento = descuento.plus(partida.descuento_monto);
  }
  return {
    subtotal: importeComoTexto(subtotal, 'subtotal'),
    impuestos_total: importeComoTexto(impuestos, 'impuestos_total'),
    total: importeComoTexto(total, 'total'),
    descuento_total: importeComoTexto(descuento, 'descuento_total'),
  };
}
