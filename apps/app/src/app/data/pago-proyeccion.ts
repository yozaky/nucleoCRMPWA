import {
  calcularAplicacionPago,
  crearId,
  fechaHoraSchema,
  idSchema,
  pagoCopiaSyncSchema,
  pagoRegistrarEntradaSchema,
} from 'shared';
import type { ContextoLocal } from './modelos-locales.js';

const fijo = (valor: string) => {
  const [entero, decimales = ''] = valor.split('.');
  return entero + '.' + decimales.padEnd(2, '0');
};
export interface NotaPagoLocal {
  readonly id: string;
  readonly folio: string;
  readonly saldo: string;
}
/** Captura provisional: el sobre local conserva version_servidor nula hasta confirmar. */
export function proyectarPagoLocal(
  entrada: unknown,
  opciones: {
    contexto: ContextoLocal;
    id: string;
    fecha: string;
    cliente_nombre: string;
    notas: readonly NotaPagoLocal[];
    generarId?: () => string;
  },
) {
  const e = pagoRegistrarEntradaSchema.parse(entrada),
    id = idSchema.parse(opciones.id);
  const fecha = fechaHoraSchema.parse(opciones.fecha),
    c = opciones.contexto;
  const calculo = calcularAplicacionPago(e.monto, e.aplicaciones, opciones.notas);
  const generarId = opciones.generarId ?? crearId;
  const meta = {
    empresa_id: c.empresa_id,
    creado_en: fecha,
    actualizado_en: fecha,
    creado_por: c.membresia_id,
    actualizado_por: c.membresia_id,
    eliminado_en: null,
    version: 1,
  };
  return pagoCopiaSyncSchema.parse({
    ...meta,
    id,
    folio_recibo: 'Recibo local',
    ...(e.moneda ? { moneda: e.moneda } : {}),
    cliente_id: e.cliente_id,
    cliente_nombre: opciones.cliente_nombre,
    metodo_clave: e.metodo_clave,
    fecha_pago: e.fecha_pago,
    monto: fijo(e.monto),
    ...calculo,
    referencia: e.referencia,
    comprobante_archivo_id: e.comprobante_archivo_id,
    estado: 'aplicado',
    registrado_por: c.membresia_id,
    cancelado_en: null,
    motivo_cancelacion: null,
    aplicaciones: e.aplicaciones.map((a) => ({
      empresa_id: c.empresa_id,
      creado_en: fecha,
      actualizado_en: fecha,
      creado_por: c.membresia_id,
      actualizado_por: c.membresia_id,
      version: 1,
      id: idSchema.parse(generarId()),
      pago_id: id,
      nota_venta_id: a.nota_venta_id,
      monto_aplicado: fijo(a.monto_aplicado),
      nota_folio: opciones.notas.find((n) => n.id === a.nota_venta_id)?.folio,
    })),
  });
}
