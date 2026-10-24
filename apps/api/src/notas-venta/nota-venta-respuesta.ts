import { notaVentaRespuestaSchema, notaVentaPartidaRespuestaSchema } from 'shared';
import type { NotaVenta, NotaVentaPartida } from '../generated/prisma/client.js';
export function datosNotaVenta(f: NotaVenta) {
  const { clave_emision, version_emision, revision_alcance, ...datos } = f;
  // Las claves de operación permanecen en el servidor.
  void clave_emision;
  void version_emision;
  void revision_alcance;
  return notaVentaRespuestaSchema.parse({
    ...datos,
    fecha_emision: f.fecha_emision.toISOString().slice(0, 10),
    fecha_vencimiento: f.fecha_vencimiento?.toISOString().slice(0, 10) ?? null,
    subtotal: f.subtotal.toFixed(2),
    descuento_total: f.descuento_total.toFixed(2),
    impuestos_total: f.impuestos_total.toFixed(2),
    total: f.total.toFixed(2),
    total_pagado: f.total_pagado.toFixed(2),
    saldo: f.saldo.toFixed(2),
    emitida_en: f.emitida_en?.toISOString() ?? null,
    cancelada_en: f.cancelada_en?.toISOString() ?? null,
    creado_en: f.creado_en.toISOString(),
    actualizado_en: f.actualizado_en.toISOString(),
    eliminado_en: f.eliminado_en?.toISOString() ?? null,
  });
}
export function datosNotaVentaPartida(f: NotaVentaPartida, costos: boolean) {
  const { costo_unitario, ...datos } = f;
  return notaVentaPartidaRespuestaSchema.parse({
    ...datos,
    ...(costos ? { costo_unitario: costo_unitario?.toFixed(2) ?? null } : {}),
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
