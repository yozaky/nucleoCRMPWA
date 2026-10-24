import { pagoRespuestaSchema, pagoAplicacionRespuestaSchema } from 'shared';
import type { Pago, PagoAplicacion } from '../generated/prisma/client.js';
export function datosPago(f: Pago, cliente_nombre: string) {
  const { clave_idempotencia, solicitud_hash, ...datos } = f;
  void clave_idempotencia;
  void solicitud_hash;
  return pagoRespuestaSchema.parse({
    ...datos,
    cliente_nombre,
    monto: f.monto.toFixed(2),
    monto_aplicado: f.monto_aplicado.toFixed(2),
    sin_aplicar: f.estado === 'aplicado' ? f.monto.minus(f.monto_aplicado).toFixed(2) : '0.00',
    fecha_pago: f.fecha_pago.toISOString().slice(0, 10),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    cancelado_en: f.cancelado_en?.toISOString() ?? null,
  });
}
export function datosAplicacionPago(f: PagoAplicacion, nota_folio: string) {
  return pagoAplicacionRespuestaSchema.parse({
    ...f,
    nota_folio,
    monto_aplicado: f.monto_aplicado.toFixed(2),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
  });
}
