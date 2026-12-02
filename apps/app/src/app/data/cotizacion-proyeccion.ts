import {
  calcularPartida,
  calcularTotales,
  cotizacionCrearEntradaSchema,
  cotizacionCopiaSyncSchema,
  cotizacionDatosOperacionSchema,
  crearId,
  idSchema,
  fechaHoraSchema,
  jsonObjetoSchema,
  type CotizacionCopiaSync,
} from 'shared';
import type { ContextoLocal } from './modelos-locales.js';

interface OpcionesProyeccion {
  contexto: ContextoLocal;
  id: string;
  cliente_nombre: string;
  fecha: string;
  anterior?: CotizacionCopiaSync;
  generarId?: () => string;
}

/** Propuesta local: conserva el folio/versión oficiales y recalcula sin números decimales. */
export function proyectarCotizacionLocal(
  entrada: unknown,
  opciones: OpcionesProyeccion,
): CotizacionCopiaSync {
  const e = cotizacionCrearEntradaSchema.parse(entrada);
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
    throw new Error('Solo puedes editar tu cotización en borrador.');
  const generarId = opciones.generarId ?? crearId;
  const partidas = e.partidas.map((p) => {
    const calculada = calcularPartida(p),
      previa = anterior?.partidas.find((f) => f.orden === p.orden);
    return {
      id: previa?.id ?? generarId(),
      empresa_id: contexto.empresa_id,
      cotizacion_id: id,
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
  return cotizacionCopiaSyncSchema.parse({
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
    oportunidad_id:
      e.oportunidad_id === undefined ? (anterior?.oportunidad_id ?? null) : e.oportunidad_id,
    fecha_emision: e.fecha_emision,
    vigencia_hasta:
      e.vigencia_hasta === undefined ? (anterior?.vigencia_hasta ?? null) : e.vigencia_hasta,
    moneda: anterior?.moneda ?? e.moneda ?? 'MXN',
    ...calcularTotales(partidas),
    condiciones: e.condiciones === undefined ? (anterior?.condiciones ?? null) : e.condiciones,
    notas_internas:
      e.notas_internas === undefined ? (anterior?.notas_internas ?? null) : e.notas_internas,
    pdf_archivo_id: null,
    enviada_en: null,
    aceptada_en: null,
    nota_venta_id: anterior?.nota_venta_id ?? null,
    partidas,
  });
}

/** El contrato de la cola es JSON; omite opcionales ausentes sin convertir importes. */
export function datosCapturaCotizacion(entrada: unknown) {
  const captura = cotizacionCrearEntradaSchema.parse(entrada);
  const datos: unknown = JSON.parse(JSON.stringify({ captura }));
  return jsonObjetoSchema.parse(cotizacionDatosOperacionSchema.parse(datos));
}
