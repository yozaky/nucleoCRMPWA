import { cotizacionSchema, cotizacionPartidaSchema } from 'shared';
import type { Cotizacion, CotizacionPartida } from '../generated/prisma/client.js';
export function datosCotizacion(f: Cotizacion) {
  const publicos: Partial<Cotizacion> = { ...f };
  delete publicos.revision_alcance;
  return cotizacionSchema.parse({
    ...publicos,
    fecha_emision: f.fecha_emision.toISOString().slice(0, 10),
    vigencia_hasta: f.vigencia_hasta?.toISOString().slice(0, 10) ?? null,
    subtotal: f.subtotal.toFixed(2),
    descuento_total: f.descuento_total.toFixed(2),
    impuestos_total: f.impuestos_total.toFixed(2),
    total: f.total.toFixed(2),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
    enviada_en: f.enviada_en?.toISOString() ?? null,
    aceptada_en: f.aceptada_en?.toISOString() ?? null,
  });
}
export function datosCotizacionPartida(f: CotizacionPartida) {
  return cotizacionPartidaSchema.parse({
    ...f,
    cantidad: f.cantidad.toFixed(3),
    precio_unitario: f.precio_unitario.toFixed(2),
    descuento_pct: f.descuento_pct.toFixed(4),
    tasa_impuesto: f.tasa_impuesto.toFixed(4),
    importe: f.importe.toFixed(2),
    impuesto_monto: f.impuesto_monto.toFixed(2),
    total_partida: f.total_partida.toFixed(2),
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
  });
}
