import {
  calcularPartida,
  calcularTotales,
  notaVentaCrearEntradaSchema,
  notaVentaCopiaSyncSchema,
  notaVentaDatosOperacionSchema,
  conservaOrigenNotaVenta,
  crearId,
  idSchema,
  fechaHoraSchema,
  jsonObjetoSchema,
  type NotaVentaCopiaSync,
} from 'shared';
import type { ContextoLocal } from './modelos-locales.js';

interface OpcionesProyeccion {
  contexto: ContextoLocal;
  id: string;
  cliente_nombre: string;
  fecha: string;
  anterior?: NotaVentaCopiaSync;
  generarId?: () => string;
}

/** Solo proyecta borradores; emitir conserva su comando transaccional del servidor. */
export function proyectarNotaVentaLocal(
  entrada: unknown,
  opciones: OpcionesProyeccion,
): NotaVentaCopiaSync {
  const e = notaVentaCrearEntradaSchema.parse(entrada),
    { contexto, fecha, anterior } = opciones;
  const id = idSchema.parse(opciones.id);
  fechaHoraSchema.parse(fecha);
  if (
    anterior &&
    (anterior.estado !== 'borrador' ||
      anterior.id !== id ||
      anterior.empresa_id !== contexto.empresa_id ||
      anterior.creado_por !== contexto.membresia_id ||
      !conservaOrigenNotaVenta(anterior, e))
  )
    throw new Error(
      'Solo puedes editar tu borrador y conservar las partidas del documento de origen.',
    );
  const generarId = opciones.generarId ?? crearId;
  const partidas =
    anterior && (anterior.pedido_id || anterior.cotizacion_id)
      ? anterior.partidas
      : e.partidas.map((p) => {
          const calculada = calcularPartida(p),
            previa = anterior?.partidas.find((f) => f.orden === p.orden);
          return {
            id: previa?.id ?? generarId(),
            empresa_id: contexto.empresa_id,
            nota_venta_id: id,
            pedido_partida_id: null,
            cotizacion_partida_id: null,
            creado_en: previa?.creado_en ?? fecha,
            actualizado_en: fecha,
            creado_por: previa?.creado_por ?? contexto.membresia_id,
            actualizado_por: contexto.membresia_id,
            eliminado_en: null,
            version: previa?.version ?? 1,
            orden: p.orden,
            producto_id: p.producto_id ?? null,
            descripcion: p.descripcion,
            unidad: p.unidad,
            cantidad: calculada.cantidad,
            precio_unitario: calculada.precio_unitario,
            precio_incluye_iva: calculada.precio_incluye_iva,
            descuento_pct: calculada.descuento_pct,
            impuesto_id: p.impuesto_id ?? null,
            tasa_impuesto: calculada.tasa_impuesto,
            exento: calculada.exento,
            importe: calculada.importe,
            impuesto_monto: calculada.impuesto_monto,
            total_partida: calculada.total_partida,
          };
        });
  return notaVentaCopiaSyncSchema.parse({
    id,
    empresa_id: contexto.empresa_id,
    creado_en: anterior?.creado_en ?? fecha,
    actualizado_en: fecha,
    creado_por: anterior?.creado_por ?? contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    eliminado_en: null,
    version: anterior?.version ?? 1,
    folio: anterior?.folio ?? 'Borrador local',
    folio_local: anterior ? anterior.folio_local : 'Borrador local',
    estado: 'borrador',
    cliente_id: e.cliente_id,
    cliente_nombre: opciones.cliente_nombre,
    vendedor_id:
      e.vendedor_id === undefined
        ? anterior
          ? anterior.vendedor_id
          : contexto.membresia_id
        : e.vendedor_id,
    pedido_id: anterior?.pedido_id ?? null,
    cotizacion_id: anterior?.cotizacion_id ?? null,
    almacen_id: e.almacen_id === undefined ? (anterior?.almacen_id ?? null) : e.almacen_id,
    fecha_emision: e.fecha_emision,
    fecha_vencimiento: null,
    condicion_pago: e.condicion_pago,
    emitida_en: null,
    total_pagado: '0.00',
    saldo: '0.00',
    estatus_cobro: 'pendiente',
    cfdi_estado: anterior?.cfdi_estado ?? 'sin_factura',
    moneda: anterior?.moneda ?? e.moneda ?? 'MXN',
    ...calcularTotales(partidas),
    notas: e.notas === undefined ? (anterior?.notas ?? null) : e.notas,
    cancelada_en: null,
    motivo_cancelacion: null,
    partidas,
  });
}

export function datosCapturaNotaVenta(entrada: unknown) {
  const captura = notaVentaCrearEntradaSchema.parse(entrada);
  const datos: unknown = JSON.parse(JSON.stringify({ captura }));
  return jsonObjetoSchema.parse(notaVentaDatosOperacionSchema.parse(datos));
}
