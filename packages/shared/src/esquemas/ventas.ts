import { Decimal } from 'decimal.js';
import { z } from 'zod';
import {
  ESTADOS_COBRO,
  ESTADOS_COTIZACION,
  ESTADOS_NOTA_VENTA,
  ESTADOS_PAGO,
  ESTADOS_PEDIDO,
  METODOS_PAGO,
  MONEDA,
  TIPOS_DOCUMENTO,
} from '../constantes.js';
import { calcularTotales, type PartidaEntrada } from '../dinero.js';
import {
  bigintSchema,
  camposDocumento,
  camposEmpresa,
  camposEntidad,
  cantidadCeroSchema,
  cantidadSchema,
  enteroSchema,
  fechaHoraSchema,
  fechaSchema,
  idSchema,
  importeSchema,
  monedaNegocioSchema,
  nombreSchema,
  porcentajeSchema,
  tasaSchema,
  textoSchema,
  versionSchema,
} from './base.js';

const DecimalVentas = Decimal.clone({ precision: 40 });
const importePositivoSchema = importeSchema.pipe(
  z
    .string()
    .refine((valor) => new DecimalVentas(valor).gt(0), 'El importe debe ser mayor que cero.'),
);
const tasaPartidaSchema = tasaSchema.pipe(
  z
    .string()
    .refine(
      (valor) => ['0', '0.08', '0.16'].some((tasa) => new DecimalVentas(valor).eq(tasa)),
      'La tasa debe ser 0, 0.08 o 0.16.',
    ),
);
const motivoCancelacionSchema = textoSchema.trim().min(1);
const horaAvisoSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/, 'Usa una hora con formato HH:mm:ss.');
const diasRecordatorioSchema = z
  .array(z.int().min(-2_147_483_648).max(2_147_483_647))
  .refine((dias) => new Set(dias).size === dias.length, 'No repitas los días de recordatorio.');

const camposPartida = {
  producto_id: idSchema.nullable(),
  descripcion: textoSchema.trim().min(1),
  unidad: nombreSchema,
  cantidad: cantidadSchema,
  precio_unitario: importeSchema,
  precio_incluye_iva: z.boolean(),
  descuento_pct: porcentajeSchema,
  impuesto_id: idSchema.nullable(),
  tasa_impuesto: tasaPartidaSchema,
};
const camposImportesPartida = {
  importe: importeSchema,
  impuesto_monto: importeSchema,
  total_partida: importeSchema,
};
const camposPartidaEntrada = {
  ...camposPartida,
  id: idSchema.optional(),
  producto_id: idSchema.nullable().optional(),
  impuesto_id: idSchema.nullable().optional(),
};

export const serieFolioSchema = z.strictObject({
  ...camposEntidad,
  tipo_documento: z.enum(TIPOS_DOCUMENTO),
  prefijo: nombreSchema,
  ultimo_numero: bigintSchema,
});

export const cotizacionSchema = z.strictObject({
  ...camposEntidad,
  ...camposDocumento,
  oportunidad_id: idSchema.nullable(),
  estado: z.enum(ESTADOS_COTIZACION),
  fecha_emision: fechaSchema,
  vigencia_hasta: fechaSchema.nullable(),
  moneda: monedaNegocioSchema,
  condiciones: textoSchema.nullable(),
  notas_internas: textoSchema.nullable(),
  pdf_archivo_id: idSchema.nullable(),
  enviada_en: fechaHoraSchema.nullable(),
  aceptada_en: fechaHoraSchema.nullable(),
});

export const cotizacionPartidaSchema = z.strictObject({
  ...camposEntidad,
  ...camposPartida,
  ...camposImportesPartida,
  cotizacion_id: idSchema,
  orden: enteroSchema,
  exento: z.boolean().default(false),
});

export const pedidoSchema = z.strictObject({
  ...camposEntidad,
  ...camposDocumento,
  moneda: monedaNegocioSchema.default(MONEDA),
  cotizacion_id: idSchema.nullable(),
  direccion_entrega_id: idSchema.nullable(),
  estado: z.enum(ESTADOS_PEDIDO),
  fecha_pedido: fechaSchema,
  entrega_estimada: fechaSchema.nullable(),
  notas: textoSchema.nullable(),
  cancelado_en: fechaHoraSchema.nullable().default(null),
  motivo_cancelacion: textoSchema.nullable().default(null),
});

export const pedidoPartidaSchema = z
  .strictObject({
    ...camposEntidad,
    ...camposPartida,
    ...camposImportesPartida,
    pedido_id: idSchema,
    orden: enteroSchema.default(0),
    exento: z.boolean().default(false),
    cotizacion_partida_id: idSchema.nullable(),
    cantidad_surtida: cantidadCeroSchema,
  })
  .refine(
    (partida) =>
      !cantidadSchema.safeParse(partida.cantidad).success ||
      !cantidadCeroSchema.safeParse(partida.cantidad_surtida).success ||
      new DecimalVentas(partida.cantidad_surtida).lte(partida.cantidad),
    {
      message: 'La cantidad surtida no puede exceder la cantidad del pedido.',
      path: ['cantidad_surtida'],
    },
  );

export const notaVentaSchema = z.strictObject({
  ...camposEntidad,
  ...camposDocumento,
  pedido_id: idSchema.nullable(),
  cotizacion_id: idSchema.nullable(),
  almacen_id: idSchema.nullable(),
  estado: z.enum(ESTADOS_NOTA_VENTA),
  condicion_pago: z.enum(['contado', 'credito']),
  fecha_emision: fechaSchema,
  fecha_vencimiento: fechaSchema.nullable(),
  total_pagado: importeSchema,
  saldo: importeSchema,
  estatus_cobro: z.enum(ESTADOS_COBRO),
  cancelada_en: fechaHoraSchema.nullable(),
  motivo_cancelacion: textoSchema.nullable(),
  cfdi_estado: z.enum(['sin_factura', 'solicitada', 'timbrada']),
});

export const notaVentaPartidaSchema = z.strictObject({
  ...camposEntidad,
  ...camposPartida,
  ...camposImportesPartida,
  nota_venta_id: idSchema,
  costo_unitario: importeSchema.nullable(),
});

export const metodoPagoSchema = z.strictObject({
  clave: z.enum(METODOS_PAGO),
  nombre: nombreSchema,
  codigo_sat: z
    .string()
    .regex(/^\d{2}$/)
    .nullable(),
});

export const pagoSchema = z
  .strictObject({
    ...camposEntidad,
    folio_recibo: z.string().min(1).max(40).nullable(),
    cliente_id: idSchema,
    metodo_clave: z.enum(METODOS_PAGO),
    fecha_pago: fechaSchema,
    moneda: monedaNegocioSchema.optional(),
    monto: importePositivoSchema,
    monto_aplicado: importeSchema,
    referencia: textoSchema.nullable(),
    comprobante_archivo_id: idSchema.nullable(),
    estado: z.enum(ESTADOS_PAGO),
    clave_idempotencia: z.string().min(1).max(200),
    registrado_por: idSchema.nullable(),
    cancelado_en: fechaHoraSchema.nullable(),
    motivo_cancelacion: textoSchema.nullable(),
  })
  .refine(
    (pago) =>
      !importePositivoSchema.safeParse(pago.monto).success ||
      !importeSchema.safeParse(pago.monto_aplicado).success ||
      new DecimalVentas(pago.monto_aplicado).lte(pago.monto),
    { message: 'El monto aplicado no puede exceder el pago.', path: ['monto_aplicado'] },
  );

export const pagoAplicacionSchema = z.strictObject({
  ...camposEmpresa,
  pago_id: idSchema,
  nota_venta_id: idSchema,
  monto_aplicado: importePositivoSchema,
});

export const recordatorioCobroSchema = z.strictObject({
  ...camposEntidad,
  nota_venta_id: idSchema,
  cliente_id: idSchema,
  destinatario_id: idSchema.nullable(),
  programado_para: fechaSchema,
  tipo: z.enum(['antes', 'vence_hoy', 'vencida']),
  canal: z.enum(['whatsapp_manual', 'correo', 'push']),
  estado: z.enum(['pendiente', 'notificado', 'enviado', 'omitido']),
  mensaje_sugerido: textoSchema.nullable(),
  atendido_en: fechaHoraSchema.nullable(),
});

export const configCobranzaSchema = z.strictObject({
  ...camposEntidad,
  dias_recordatorio: diasRecordatorioSchema,
  notificar_push: z.boolean(),
  hora_aviso: horaAvisoSchema,
});

export const cotizacionPartidaCrearSchema = z.strictObject({
  ...camposPartidaEntrada,
  orden: enteroSchema,
  exento: z.boolean().optional(),
});
export const pedidoPartidaCrearSchema = z.strictObject(camposPartidaEntrada);
export const notaVentaPartidaCrearSchema = z.strictObject(camposPartidaEntrada);

/** Detecta desbordamientos antes de persistir; la API sigue siendo quien calcula los totales. */
function validarPartidas(partidas: PartidaEntrada[] | undefined, contexto: z.RefinementCtx): void {
  if (partidas === undefined) return;
  // Zod puede ejecutar refinamientos aunque otro campo ya tenga un error de formato.
  if (
    partidas.some(
      (partida) =>
        !cantidadSchema.safeParse(partida.cantidad).success ||
        !importeSchema.safeParse(partida.precio_unitario).success ||
        !porcentajeSchema.safeParse(partida.descuento_pct).success ||
        !tasaPartidaSchema.safeParse(partida.tasa_impuesto).success,
    )
  )
    return;
  try {
    calcularTotales(partidas);
  } catch {
    contexto.addIssue({
      code: 'custom',
      path: ['partidas'],
      message: 'Los importes calculados exceden el máximo permitido.',
    });
  }
}

function validarIdentificadoresPartidas(
  partidas: { id?: string | undefined }[] | undefined,
  contexto: z.RefinementCtx,
): void {
  const identificadores = partidas?.flatMap((partida) => (partida.id ? [partida.id] : [])) ?? [];
  if (new Set(identificadores).size !== identificadores.length) {
    contexto.addIssue({
      code: 'custom',
      path: ['partidas'],
      message: 'No repitas el identificador de una partida.',
    });
  }
}

const camposCotizacionEntrada = {
  cliente_id: idSchema,
  oportunidad_id: idSchema.nullable().optional(),
  vendedor_id: idSchema.nullable().optional(),
  fecha_emision: fechaSchema,
  vigencia_hasta: fechaSchema.nullable().optional(),
  moneda: monedaNegocioSchema.optional(),
  condiciones: textoSchema.nullable().optional(),
  notas_internas: textoSchema.nullable().optional(),
  partidas: z.array(cotizacionPartidaCrearSchema).min(1),
};
const camposPedidoEntrada = {
  cliente_id: idSchema,
  moneda: monedaNegocioSchema.optional(),
  vendedor_id: idSchema.nullable().optional(),
  direccion_entrega_id: idSchema.nullable().optional(),
  fecha_pedido: fechaSchema,
  entrega_estimada: fechaSchema.nullable().optional(),
  notas: textoSchema.nullable().optional(),
  partidas: z.array(pedidoPartidaCrearSchema).min(1),
};
const camposNotaVentaEntrada = {
  cliente_id: idSchema,
  vendedor_id: idSchema.nullable().optional(),
  almacen_id: idSchema.nullable().optional(),
  condicion_pago: z.enum(['contado', 'credito']),
  fecha_emision: fechaSchema,
  partidas: z.array(notaVentaPartidaCrearSchema).min(1),
};

export function validarDocumento(
  documento: { partidas?: (PartidaEntrada & { id?: string | undefined })[] | undefined },
  contexto: z.RefinementCtx,
): void {
  validarPartidas(documento.partidas, contexto);
  validarIdentificadoresPartidas(documento.partidas, contexto);
}

export const cotizacionCrearSchema = z
  .strictObject({
    ...camposCotizacionEntrada,
    id: idSchema.optional(),
  })
  .superRefine(validarDocumento);
export const cotizacionActualizarSchema = z
  .strictObject(camposCotizacionEntrada)
  .partial()
  .extend({
    version: versionSchema,
  })
  .superRefine(validarDocumento);
export const pedidoCrearSchema = z
  .strictObject({
    ...camposPedidoEntrada,
    id: idSchema.optional(),
  })
  .superRefine(validarDocumento);
export const pedidoActualizarSchema = z
  .strictObject(camposPedidoEntrada)
  .partial()
  .extend({
    version: versionSchema,
  })
  .superRefine(validarDocumento);
export const notaVentaCrearSchema = z
  .strictObject({
    ...camposNotaVentaEntrada,
    id: idSchema.optional(),
  })
  .superRefine(validarDocumento);
export const notaVentaActualizarSchema = z
  .strictObject(camposNotaVentaEntrada)
  .partial()
  .extend({
    version: versionSchema,
  })
  .superRefine(validarDocumento);

export const cotizacionEnviarEntradaSchema = z.strictObject({ version: versionSchema });
export const cotizacionAceptarEntradaSchema = z.strictObject({ version: versionSchema });
export const cotizacionRechazarEntradaSchema = z.strictObject({ version: versionSchema });
export const cotizacionConvertirEntradaSchema = z.strictObject({
  version: versionSchema,
  destino: z.enum(['pedido', 'nota_venta']),
});
export const pedidoConfirmarEntradaSchema = z.strictObject({ version: versionSchema });
export const pedidoCancelarEntradaSchema = z.strictObject({ version: versionSchema });
export const pedidoConvertirEntradaSchema = z.strictObject({ version: versionSchema });
export const pedidoSurtirEntradaSchema = z
  .strictObject({
    version: versionSchema,
    partidas: z
      .array(
        z.strictObject({
          pedido_partida_id: idSchema,
          cantidad: cantidadSchema,
        }),
      )
      .min(1)
      .max(100),
  })
  .refine(
    (entrada) =>
      new Set(entrada.partidas.map((partida) => partida.pedido_partida_id)).size ===
      entrada.partidas.length,
    { message: 'No repitas una partida en el surtido.', path: ['partidas'] },
  );
export const notaVentaEmitirEntradaSchema = z.strictObject({ version: versionSchema });
export const notaVentaCancelarEntradaSchema = z.strictObject({
  version: versionSchema,
  motivo_cancelacion: motivoCancelacionSchema,
});

export const pagoAplicacionCrearSchema = z.strictObject({
  nota_venta_id: idSchema,
  monto_aplicado: importePositivoSchema,
});
export const pagoCrearSchema = z
  .strictObject({
    id: idSchema.optional(),
    cliente_id: idSchema,
    moneda: monedaNegocioSchema.optional(),
    metodo_clave: z.enum(METODOS_PAGO),
    fecha_pago: fechaSchema,
    monto: importePositivoSchema,
    referencia: textoSchema.nullable().optional(),
    comprobante_archivo_id: idSchema.nullable().optional(),
    aplicaciones: z.array(pagoAplicacionCrearSchema),
  })
  .superRefine((pago, contexto) => {
    if (
      new Set(pago.aplicaciones.map((aplicacion) => aplicacion.nota_venta_id)).size !==
      pago.aplicaciones.length
    ) {
      contexto.addIssue({
        code: 'custom',
        path: ['aplicaciones'],
        message: 'No repitas una nota de venta en las aplicaciones.',
      });
    }
    if (
      !importePositivoSchema.safeParse(pago.monto).success ||
      pago.aplicaciones.some(
        (aplicacion) => !importePositivoSchema.safeParse(aplicacion.monto_aplicado).success,
      )
    )
      return;
    const aplicado = pago.aplicaciones.reduce(
      (total, aplicacion) => total.plus(aplicacion.monto_aplicado),
      new DecimalVentas('0'),
    );
    if (aplicado.gt(pago.monto)) {
      contexto.addIssue({
        code: 'custom',
        path: ['aplicaciones'],
        message: 'Las aplicaciones no pueden exceder el monto del pago.',
      });
    }
  });
export const pagoCancelarEntradaSchema = z.strictObject({
  version: versionSchema,
  motivo_cancelacion: motivoCancelacionSchema,
});
export const configCobranzaActualizarSchema = z.strictObject({
  version: versionSchema,
  dias_recordatorio: diasRecordatorioSchema,
  notificar_push: z.boolean(),
  hora_aviso: horaAvisoSchema,
});
export const recordatorioCobroMarcarEnviadoEntradaSchema = z.strictObject({
  version: versionSchema,
});

export type SerieFolio = z.infer<typeof serieFolioSchema>;
export type Cotizacion = z.infer<typeof cotizacionSchema>;
export type CotizacionPartida = z.infer<typeof cotizacionPartidaSchema>;
export type Pedido = z.infer<typeof pedidoSchema>;
export type PedidoPartida = z.infer<typeof pedidoPartidaSchema>;
export type NotaVenta = z.infer<typeof notaVentaSchema>;
export type NotaVentaPartida = z.infer<typeof notaVentaPartidaSchema>;
export type MetodoPago = z.infer<typeof metodoPagoSchema>;
export type Pago = z.infer<typeof pagoSchema>;
export type PagoAplicacion = z.infer<typeof pagoAplicacionSchema>;
export type RecordatorioCobro = z.infer<typeof recordatorioCobroSchema>;
export type ConfigCobranza = z.infer<typeof configCobranzaSchema>;
export type CotizacionCrear = z.infer<typeof cotizacionCrearSchema>;
export type CotizacionActualizar = z.infer<typeof cotizacionActualizarSchema>;
export type PedidoCrear = z.infer<typeof pedidoCrearSchema>;
export type PedidoActualizar = z.infer<typeof pedidoActualizarSchema>;
export type NotaVentaCrear = z.infer<typeof notaVentaCrearSchema>;
export type NotaVentaActualizar = z.infer<typeof notaVentaActualizarSchema>;
export type PagoCrear = z.infer<typeof pagoCrearSchema>;
