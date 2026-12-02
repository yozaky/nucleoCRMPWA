import {
  calcularPartida,
  calcularTotales,
  pedidoCrearEntradaSchema,
  pedidoCopiaSyncSchema,
  pedidoDatosOperacionSchema,
  crearId,
  idSchema,
  fechaHoraSchema,
  jsonObjetoSchema,
  type PedidoCopiaSync,
} from 'shared';
import type { ContextoLocal } from './modelos-locales.js';

interface OpcionesProyeccion {
  contexto: ContextoLocal;
  id: string;
  cliente_nombre: string;
  fecha: string;
  anterior?: PedidoCopiaSync;
  generarId?: () => string;
}

/** Propuesta local: conserva el folio/versión oficiales y recalcula sin números decimales. */
export function proyectarPedidoLocal(
  entrada: unknown,
  opciones: OpcionesProyeccion,
): PedidoCopiaSync {
  const e = pedidoCrearEntradaSchema.parse(entrada);
  const { contexto, fecha } = opciones;
  const id = idSchema.parse(opciones.id),
    anterior = opciones.anterior;
  fechaHoraSchema.parse(fecha);
  if (
    anterior &&
    (anterior.estado !== 'borrador' ||
      anterior.id !== id ||
      anterior.empresa_id !== contexto.empresa_id ||
      anterior.creado_por !== contexto.membresia_id)
  )
    throw new Error('Solo puedes editar tu pedido en borrador.');
  const generarId = opciones.generarId ?? crearId;
  const partidas = e.partidas.map((p) => {
    const calculada = calcularPartida(p),
      previa = anterior?.partidas.find((f) => f.orden === p.orden);
    return {
      id: previa?.id ?? generarId(),
      empresa_id: contexto.empresa_id,
      pedido_id: id,
      cotizacion_partida_id: previa?.cotizacion_partida_id ?? null,
      cantidad_surtida: '0.000',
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
      cantidad: p.cantidad,
      precio_unitario: p.precio_unitario,
      precio_incluye_iva: p.precio_incluye_iva,
      descuento_pct: p.descuento_pct,
      impuesto_id: p.impuesto_id ?? null,
      tasa_impuesto: p.tasa_impuesto,
      exento: calculada.exento,
      importe: calculada.importe,
      impuesto_monto: calculada.impuesto_monto,
      total_partida: calculada.total_partida,
    };
  });
  return pedidoCopiaSyncSchema.parse({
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
    cotizacion_id: anterior?.cotizacion_id ?? null,
    direccion_entrega_id:
      e.direccion_entrega_id === undefined
        ? (anterior?.direccion_entrega_id ?? null)
        : e.direccion_entrega_id,
    fecha_pedido: e.fecha_pedido,
    entrega_estimada:
      e.entrega_estimada === undefined ? (anterior?.entrega_estimada ?? null) : e.entrega_estimada,
    moneda: anterior?.moneda ?? e.moneda ?? 'MXN',
    ...calcularTotales(partidas),
    notas: e.notas === undefined ? (anterior?.notas ?? null) : e.notas,
    cancelado_en: null,
    motivo_cancelacion: null,
    nota_venta_id: anterior?.nota_venta_id ?? null,
    partidas,
  });
}

/** El contrato de la cola es JSON; omite opcionales ausentes sin convertir importes. */
export function datosCapturaPedido(entrada: unknown) {
  const captura = pedidoCrearEntradaSchema.parse(entrada);
  const datos: unknown = JSON.parse(JSON.stringify({ captura }));
  return jsonObjetoSchema.parse(pedidoDatosOperacionSchema.parse(datos));
}
