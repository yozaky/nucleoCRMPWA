import Decimal from 'decimal.js';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { v7 } from 'uuid';
import type { MonedaNegocio, TipoDocumento } from './constantes.js';

const Dinero = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const formatoMxn = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatosMoneda: Record<MonedaNegocio, Intl.NumberFormat> = {
  MXN: formatoMxn,
  USD: new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'code',
  }),
  EUR: new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'EUR',
    currencyDisplay: 'code',
  }),
};
const prefijos: Record<TipoDocumento, string> = {
  cotizacion: 'COT',
  pedido: 'PED',
  nota_venta: 'NV',
  recibo: 'REC',
};

export function crearId(): string {
  return v7();
}

/** Acepta captura nacional mexicana o prefijo internacional; rechaza extensiones y texto ajeno. */
export function normalizarTelefono(valor: string): string {
  if (!/^[+\d\s().-]+$/.test(valor) || valor.length > 40) {
    throw new Error('Escribe un teléfono válido con clave de país si no es de México.');
  }
  const telefono = parsePhoneNumberFromString(valor.trim(), 'MX');
  if (!telefono || !telefono.isValid() || telefono.ext) {
    throw new Error('Revisa el teléfono; para México escribe sus 10 dígitos.');
  }
  return telefono.number;
}

export function enlaceWhatsApp(telefono: string, mensaje?: string): string {
  const url = new URL(`https://wa.me/${normalizarTelefono(telefono).slice(1)}`);
  if (mensaje) url.searchParams.set('text', mensaje);
  return url.href;
}

/** Valida estructura y fecha; no consulta inscripción ni situación fiscal ante el SAT. */
export function esRfcValido(valor: string): boolean {
  const rfc = valor.trim().toUpperCase();
  const partes = /^[A-ZÑ&]{3,4}(\d{2})(\d{2})(\d{2})[A-Z\d]{3}$/.exec(rfc);
  if (!partes) return false;
  const anio = 2000 + Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
  );
}

export function normalizarRfc(valor: string): string {
  if (!esRfcValido(valor))
    throw new Error('Revisa el RFC: debe tener 12 o 13 caracteres y una fecha válida.');
  return valor.trim().toUpperCase();
}

export function formatearFolio(tipo: TipoDocumento, numero: bigint | string | number): string {
  if (
    !Object.hasOwn(prefijos, tipo) ||
    (typeof numero === 'number' && !Number.isSafeInteger(numero)) ||
    !/^\d+$/.test(String(numero))
  )
    throw new Error('El folio necesita un número entero válido.');
  const entero = BigInt(numero);
  if (entero < 1n || entero > 9_223_372_036_854_775_807n)
    throw new Error('El número de folio está fuera de rango.');
  return `${prefijos[tipo]}-${entero.toString().padStart(6, '0')}`;
}

/** Ordena importes con signo sin perder centavos ni aceptar texto no monetario. */
export function compararImportes(a: string, b: string): number {
  for (const valor of [a, b])
    if (typeof valor !== 'string' || !/^-?\d{1,12}(?:\.\d{1,2})?$/.test(valor))
      throw new Error('El importe no tiene un formato válido.');
  return new Dinero(a).comparedTo(new Dinero(b));
}
/** Compara totales agregados con la misma precisión que el cálculo de cobranza. */
export function compararImportesAgregados(a: string, b: string): number {
  for (const valor of [a, b])
    if (typeof valor !== 'string' || !/^-?\d{1,18}(?:\.\d{1,2})?$/.test(valor))
      throw new Error('El importe agregado no tiene un formato válido.');
  return new Dinero(a).comparedTo(new Dinero(b));
}

/** Usa BigInt y partes del formato para conservar centavos sin convertirlos a number. */
export function formatearImporte(valor: string, moneda: MonedaNegocio = 'MXN'): string {
  if (typeof valor !== 'string' || !/^-?\d{1,12}(?:\.\d{1,2})?$/.test(valor))
    throw new Error('El importe no tiene un formato válido.');
  return formatearMonedaExacta(valor, moneda);
}
/** Un agregado de cobranza puede superar el importe máximo de una fila. */
export function formatearImporteAgregado(valor: string, moneda: MonedaNegocio = 'MXN'): string {
  if (typeof valor !== 'string' || !/^-?\d{1,18}(?:\.\d{1,2})?$/.test(valor))
    throw new Error('El importe agregado no tiene un formato válido.');
  return formatearMonedaExacta(valor, moneda);
}
function formatearMonedaExacta(valor: string, moneda: MonedaNegocio): string {
  const importe = new Dinero(valor);
  const [entero, fraccion] = importe.abs().toFixed(2).split('.');
  if (!entero || fraccion === undefined) throw new Error('No se pudo formatear el importe.');
  const texto = formatosMoneda[moneda]
    .formatToParts(BigInt(entero))
    .map((parte) => (parte.type === 'fraction' ? fraccion : parte.value))
    .join('');
  return importe.lt(0) ? `-${texto}` : texto;
}
