import { z } from 'zod';
import { Decimal } from 'decimal.js';
import {
  notaVentaCrearEntradaSchema,
  notaVentaResumenSchema,
  notaVentaPartidaRespuestaSchema,
  type NotaVentaCrearEntrada,
} from './notas-venta.js';
import { operacionPushSchema } from './transversales.js';
import { calcularPartida, calcularTotales } from '../dinero.js';

/** Solo captura borradores; la emisión y sus efectos conservan sus comandos. */
export const MAX_BYTES_CAPTURA_NOTA_VENTA = 128 * 1024;
export const notaVentaDatosOperacionSchema = z
  .strictObject({ captura: notaVentaCrearEntradaSchema })
  .refine(
    (d) => new TextEncoder().encode(JSON.stringify(d)).byteLength <= MAX_BYTES_CAPTURA_NOTA_VENTA,
    'La nota de venta ocupa demasiado espacio. Reduce el texto o las partidas antes de guardar.',
  );
export const notaVentaOperacionSyncSchema = z
  .strictObject({
    ...operacionPushSchema.shape,
    entidad: z.literal('nota_venta'),
    tipo: z.enum(['nota_venta.crear', 'nota_venta.actualizar']),
    datos: notaVentaDatosOperacionSchema,
  })
  .refine(
    (op) => (op.tipo === 'nota_venta.crear') === (op.base_version === null),
    'Crear requiere una versión de origen vacía; editar requiere la versión conocida.',
  );
export type NotaVentaOperacionSync = z.infer<typeof notaVentaOperacionSyncSchema>;

/** La emisión solo identifica una revisión; importes, saldo y stock son del servidor. */
export const notaVentaEmitirOperacionSyncSchema = z.strictObject({
  ...operacionPushSchema.shape,
  entidad: z.literal('nota_venta'),
  tipo: z.literal('nota_venta.emitir'),
  base_version: operacionPushSchema.shape.base_version.unwrap(),
  datos: z.strictObject({}),
});
export type NotaVentaEmitirOperacionSync = z.infer<typeof notaVentaEmitirOperacionSyncSchema>;

const DecimalSync = Decimal.clone({ precision: 40 });
/** La copia es completa y no contiene costos ni claves internas de emisión. */
export const notaVentaCopiaSyncSchema = notaVentaResumenSchema
  .extend({
    partidas: z
      .array(notaVentaPartidaRespuestaSchema.omit({ costo_unitario: true }))
      .min(1)
      .max(100),
  })
  .superRefine((d, c) => {
    const error = (path: (string | number)[], message: string) =>
      c.addIssue({ code: 'custom', path, message });
    if (d.eliminado_en !== null)
      error(['eliminado_en'], 'Una nota retirada se comunica como borrado.');
    for (const campo of ['fecha_emision', 'fecha_vencimiento'] as const)
      if (d[campo]?.startsWith('0000-')) error([campo], 'Usa una fecha válida a partir del año 1.');
    if (
      d.fecha_vencimiento &&
      (d.fecha_vencimiento < d.fecha_emision ||
        (d.condicion_pago === 'contado' && d.fecha_vencimiento !== d.fecha_emision))
    )
      error(
        ['fecha_vencimiento'],
        'El vencimiento no corresponde con la fecha y condición de pago.',
      );
    if (d.estado === 'borrador') {
      if (
        d.emitida_en !== null ||
        d.fecha_vencimiento !== null ||
        d.total_pagado !== '0.00' ||
        d.saldo !== '0.00' ||
        d.estatus_cobro !== 'pendiente'
      )
        error(['estado'], 'Un borrador no tiene emisión, vencimiento ni cobros.');
    } else if (!d.emitida_en || !d.fecha_vencimiento)
      error(['estado'], 'La nota emitida o cancelada conserva sus datos de emisión.');
    if (d.estado === 'cancelada') {
      if (
        !d.cancelada_en ||
        !d.motivo_cancelacion?.trim() ||
        d.motivo_cancelacion.length > 1000 ||
        d.total_pagado !== '0.00' ||
        d.saldo !== '0.00'
      )
        error(['estado'], 'La cancelación requiere motivo, fecha y cobros sin aplicar.');
    } else if (d.cancelada_en !== null || d.motivo_cancelacion !== null)
      error(['estado'], 'Los datos de cancelación no corresponden con el estado.');
    const ids = new Set<string>(),
      ordenes = new Set<number>(),
      pedidos = new Set<string>(),
      cotizaciones = new Set<string>();
    d.partidas.forEach((p, i) => {
      if (
        p.empresa_id !== d.empresa_id ||
        p.nota_venta_id !== d.id ||
        p.eliminado_en !== null ||
        ids.has(p.id) ||
        ordenes.has(p.orden) ||
        (d.pedido_id === null ? p.pedido_partida_id !== null : p.pedido_partida_id === null) ||
        (d.cotizacion_id === null
          ? p.cotizacion_partida_id !== null
          : p.cotizacion_partida_id === null) ||
        (p.pedido_partida_id !== null && pedidos.has(p.pedido_partida_id)) ||
        (p.cotizacion_partida_id !== null && cotizaciones.has(p.cotizacion_partida_id))
      )
        error(['partidas', i], 'La partida no corresponde con la copia o su documento de origen.');
      ids.add(p.id);
      ordenes.add(p.orden);
      if (p.pedido_partida_id) pedidos.add(p.pedido_partida_id);
      if (p.cotizacion_partida_id) cotizaciones.add(p.cotizacion_partida_id);
    });
    try {
      if (d.estado === 'emitida') {
        const pagado = new DecimalSync(d.total_pagado),
          saldo = new DecimalSync(d.saldo),
          total = new DecimalSync(d.total);
        if (
          pagado.lt(0) ||
          saldo.lt(0) ||
          pagado.gt(total) ||
          total.minus(pagado).toFixed(2) !== d.saldo ||
          (saldo.isZero()
            ? d.estatus_cobro !== 'pagada'
            : d.estatus_cobro === 'pagada' ||
              (d.estatus_cobro === 'parcial'
                ? pagado.isZero()
                : d.estatus_cobro === 'pendiente' && !pagado.isZero()))
        )
          error(['saldo'], 'Los importes y el estado de cobro no corresponden.');
      }
      d.partidas.forEach((p, i) => {
        const calculada = calcularPartida(p);
        for (const campo of ['importe', 'impuesto_monto', 'total_partida'] as const)
          if (calculada[campo] !== p[campo])
            error(
              ['partidas', i, campo],
              'El importe no coincide con los datos históricos de la partida.',
            );
      });
      const totales = calcularTotales(d.partidas);
      for (const campo of ['subtotal', 'descuento_total', 'impuestos_total', 'total'] as const)
        if (totales[campo] !== d[campo])
          error([campo], 'El total no coincide con las partidas de la copia.');
    } catch {
      error(['partidas'], 'Las cantidades o los importes de la copia exceden el rango permitido.');
    }
  });
export type NotaVentaCopiaSync = z.infer<typeof notaVentaCopiaSyncSchema>;

/** Una captura completa de una conversión solo puede cambiar su cabecera operativa. */
export function conservaOrigenNotaVenta(
  copia: NotaVentaCopiaSync,
  captura: NotaVentaCrearEntrada,
): boolean {
  if (!copia.pedido_id && !copia.cotizacion_id) return true;
  if (
    captura.cliente_id !== copia.cliente_id ||
    (captura.vendedor_id !== undefined && captura.vendedor_id !== copia.vendedor_id) ||
    captura.partidas.length !== copia.partidas.length
  )
    return false;
  return captura.partidas.every((p) => {
    const anterior = copia.partidas.find((f) => f.orden === p.orden);
    return (
      anterior !== undefined &&
      (p.producto_id ?? null) === anterior.producto_id &&
      (p.impuesto_id ?? null) === anterior.impuesto_id &&
      p.descripcion === anterior.descripcion &&
      p.unidad === anterior.unidad &&
      p.precio_incluye_iva === anterior.precio_incluye_iva &&
      (p.exento ?? false) === anterior.exento &&
      (['cantidad', 'precio_unitario', 'descuento_pct', 'tasa_impuesto'] as const).every((campo) =>
        new DecimalSync(p[campo]).eq(anterior[campo]),
      )
    );
  });
}
