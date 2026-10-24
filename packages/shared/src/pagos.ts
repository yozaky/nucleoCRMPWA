import { Decimal } from 'decimal.js';
import { fechaSchema, idSchema, importeSchema } from './esquemas/base.js';
import type { ESTADOS_COBRO } from './constantes.js';

const DecimalPago = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const MAXIMO = new DecimalPago('999999999999.99');
export interface AplicacionPagoEntrada {
  readonly nota_venta_id: string;
  readonly monto_aplicado: string;
}
export interface NotaDisponiblePago {
  readonly id: string;
  readonly saldo: string;
}
export interface NotaParaSugerirPago extends NotaDisponiblePago {
  readonly fecha_emision: string;
}
function leer(valor: string): Decimal {
  return new DecimalPago(importeSchema.parse(valor));
}
function positivo(valor: string): Decimal {
  const monto = leer(valor);
  if (monto.isZero()) throw new RangeError('El monto debe ser mayor que cero.');
  return monto;
}
function resultado(valor: Decimal, conSigno = false): string {
  if (!valor.isFinite() || valor.abs().gt(MAXIMO) || (!conSigno && valor.isNegative()))
    throw new RangeError('El importe excede el rango de NUMERIC(14,2).');
  return valor.toFixed(2);
}
function fecha(valor: string): string {
  fechaSchema.parse(valor);
  if (valor.startsWith('0000-')) throw new RangeError('Usa una fecha a partir del año 1.');
  return valor;
}
function notasDisponibles(notas: readonly NotaDisponiblePago[]) {
  const saldos = new Map<string, Decimal>();
  for (const nota of notas) {
    const id = idSchema.parse(nota.id).toLowerCase();
    if (saldos.has(id)) throw new RangeError('No repitas una nota de venta.');
    saldos.set(id, leer(nota.saldo));
  }
  return saldos;
}

/** Los saldos disponibles proceden de notas autorizadas y bloqueadas por el servidor. */
export function calcularAplicacionPago(
  monto: string,
  aplicaciones: readonly AplicacionPagoEntrada[],
  notas: readonly NotaDisponiblePago[],
): { monto_aplicado: string; sin_aplicar: string } {
  const importe = positivo(monto),
    saldos = notasDisponibles(notas),
    usadas = new Set<string>();
  let aplicado = new DecimalPago(0);
  for (const aplicacion of aplicaciones) {
    const id = idSchema.parse(aplicacion.nota_venta_id).toLowerCase();
    if (usadas.has(id)) throw new RangeError('No repitas una nota de venta en las aplicaciones.');
    usadas.add(id);
    const saldo = saldos.get(id),
      abono = positivo(aplicacion.monto_aplicado);
    if (!saldo) throw new RangeError('La nota de venta no está disponible para este pago.');
    if (abono.gt(saldo)) throw new RangeError('El abono excede el saldo disponible de la nota.');
    aplicado = aplicado.plus(abono);
  }
  if (aplicado.gt(importe)) throw new RangeError('Las aplicaciones exceden el monto del pago.');
  return { monto_aplicado: resultado(aplicado), sin_aplicar: resultado(importe.minus(aplicado)) };
}

/** Recibe únicamente aplicaciones de pagos vigentes; cancelar se refleja al excluirlas. */
export function calcularSaldoNota(entrada: {
  readonly total: string;
  readonly aplicaciones: readonly string[];
  readonly fecha_vencimiento: string;
  readonly hoy: string;
}): { total_pagado: string; saldo: string; estatus_cobro: (typeof ESTADOS_COBRO)[number] } {
  const total = leer(entrada.total),
    vencimiento = fecha(entrada.fecha_vencimiento),
    hoy = fecha(entrada.hoy);
  const pagado = entrada.aplicaciones.reduce((s, v) => s.plus(leer(v)), new DecimalPago(0));
  if (pagado.gt(total)) throw new RangeError('Los abonos exceden el total de la nota.');
  const saldo = total.minus(pagado);
  return {
    total_pagado: resultado(pagado),
    saldo: resultado(saldo),
    estatus_cobro: saldo.isZero()
      ? 'pagada'
      : vencimiento < hoy
        ? 'vencida'
        : pagado.isZero()
          ? 'pendiente'
          : 'parcial',
  };
}

/** El saldo a favor se conserva con signo negativo; nunca se convierte en cero. */
export function calcularSaldoCliente(
  saldosNotas: readonly string[],
  pagosSinAplicar: readonly string[],
): string {
  const sumar = (valores: readonly string[]) =>
    valores.reduce((s, v) => s.plus(leer(v)), new DecimalPago(0));
  return resultado(sumar(saldosNotas).minus(sumar(pagosSinAplicar)), true);
}

/** Sugiere las notas más antiguas por fecha de emisión e id; conserva las entradas. */
export function sugerirAplicacionesPago(
  monto: string,
  notas: readonly NotaParaSugerirPago[],
): AplicacionPagoEntrada[] {
  let disponible = positivo(monto);
  const saldos = notasDisponibles(notas);
  const ordenadas = notas
    .map((n) => ({
      ...n,
      id: idSchema.parse(n.id).toLowerCase(),
      fecha_emision: fecha(n.fecha_emision),
    }))
    .sort((a, b) => a.fecha_emision.localeCompare(b.fecha_emision) || a.id.localeCompare(b.id));
  const aplicaciones: AplicacionPagoEntrada[] = [];
  for (const n of ordenadas) {
    if (disponible.isZero()) break;
    const saldo = saldos.get(n.id)!;
    if (saldo.isZero()) continue;
    const abono = saldo.lte(disponible) ? saldo : disponible;
    aplicaciones.push({ nota_venta_id: n.id, monto_aplicado: resultado(abono) });
    disponible = disponible.minus(abono);
  }
  return aplicaciones;
}
