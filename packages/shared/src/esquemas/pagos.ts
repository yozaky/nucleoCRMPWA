import { z } from 'zod';
import { Decimal } from 'decimal.js';
import {
  camposEntidad,
  camposEmpresa,
  idSchema,
  nombreSchema,
  importeSchema,
  fechaSchema,
  monedaNegocioSchema,
} from './base.js';
import {
  pagoSchema,
  pagoCrearSchema,
  pagoAplicacionSchema,
  pagoCancelarEntradaSchema,
  metodoPagoSchema,
} from './ventas.js';
import { paginacionSchema } from './transversales.js';
const DecimalPago = Decimal.clone({ precision: 40 });
export const fechaPagoSchema = fechaSchema.refine(
  (v) => !v.startsWith('0000-'),
  'Usa una fecha a partir del año 1.',
);
export const camposPeriodoCobranza = {
  fecha_desde: fechaPagoSchema.optional(),
  fecha_hasta: fechaPagoSchema.optional(),
};
export function validarPeriodoCobranza(
  e: { fecha_desde?: string | undefined; fecha_hasta?: string | undefined },
  c: z.RefinementCtx,
) {
  if (e.fecha_desde && e.fecha_hasta && e.fecha_desde > e.fecha_hasta)
    c.addIssue({
      code: 'custom',
      path: ['fecha_hasta'],
      message: 'La fecha final debe ser igual o posterior a la inicial.',
    });
}
/** Reutiliza las reglas existentes y elimina las columnas que asigna el servidor. */
export const pagoRegistrarEntradaSchema = z
  .strictObject({
    cliente_id: idSchema,
    metodo_clave: pagoCrearSchema.shape.metodo_clave,
    fecha_pago: fechaPagoSchema,
    monto: pagoCrearSchema.shape.monto,
    moneda: monedaNegocioSchema.optional(),
    referencia: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .transform((v) => v || null),
    comprobante_archivo_id: idSchema
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    aplicaciones: pagoCrearSchema.shape.aplicaciones.max(100),
  })
  .superRefine((e, c) => {
    const valido = pagoCrearSchema.safeParse(e);
    if (!valido.success)
      for (const issue of valido.error.issues)
        c.addIssue({ code: 'custom', path: issue.path, message: issue.message });
  });
export const pagoCancelarComandoSchema = pagoCancelarEntradaSchema.extend({
  motivo_cancelacion: pagoCancelarEntradaSchema.shape.motivo_cancelacion.max(1000),
});
const p = pagoSchema.shape;
export const pagoRespuestaSchema = z
  .strictObject({
    ...camposEntidad,
    folio_recibo: z.string().min(1).max(40),
    cliente_id: idSchema,
    cliente_nombre: nombreSchema,
    metodo_clave: p.metodo_clave,
    fecha_pago: fechaPagoSchema,
    monto: p.monto,
    moneda: monedaNegocioSchema.optional(),
    monto_aplicado: p.monto_aplicado,
    sin_aplicar: importeSchema,
    referencia: p.referencia,
    comprobante_archivo_id: p.comprobante_archivo_id,
    estado: p.estado,
    registrado_por: p.registrado_por,
    cancelado_en: p.cancelado_en,
    motivo_cancelacion: p.motivo_cancelacion,
  })
  .superRefine((v, c) => {
    const monto = new DecimalPago(v.monto),
      aplicado = new DecimalPago(v.monto_aplicado);
    if (aplicado.gt(monto))
      c.addIssue({
        code: 'custom',
        path: ['monto_aplicado'],
        message: 'El monto aplicado no puede exceder el pago.',
      });
    if (
      v.estado === 'cancelado'
        ? !v.cancelado_en ||
          !v.motivo_cancelacion?.trim() ||
          !aplicado.isZero() ||
          v.sin_aplicar !== '0.00'
        : v.cancelado_en !== null ||
          v.motivo_cancelacion !== null ||
          !monto.minus(aplicado).eq(v.sin_aplicar)
    )
      c.addIssue({
        code: 'custom',
        path: ['estado'],
        message: 'Los importes y datos de cancelación no corresponden con el estado del pago.',
      });
  });
export const pagoAplicacionRespuestaSchema = z.strictObject({
  ...camposEmpresa,
  pago_id: idSchema,
  nota_venta_id: idSchema,
  monto_aplicado: pagoAplicacionSchema.shape.monto_aplicado,
  nota_folio: z.string().min(1).max(40),
});
export const pagoDetalleSchema = z
  .strictObject({
    pago: pagoRespuestaSchema,
    aplicaciones: z.array(pagoAplicacionRespuestaSchema).max(100),
  })
  .superRefine((d, c) => {
    const ids = new Set(d.aplicaciones.map((a) => a.nota_venta_id));
    const total = d.aplicaciones.reduce((s, a) => s.plus(a.monto_aplicado), new DecimalPago(0));
    if (
      ids.size !== d.aplicaciones.length ||
      d.aplicaciones.some((a) => a.empresa_id !== d.pago.empresa_id || a.pago_id !== d.pago.id) ||
      total.gt(d.pago.monto) ||
      (d.pago.estado === 'aplicado' && !total.eq(d.pago.monto_aplicado))
    )
      c.addIssue({
        code: 'custom',
        path: ['aplicaciones'],
        message: 'Las aplicaciones no corresponden con el pago.',
      });
  });
export const pagosConsultaSchema = paginacionSchema
  .extend({
    cursor: idSchema.optional(),
    cliente_id: idSchema.optional(),
    estado: p.estado.optional(),
    q: z.string().trim().max(200).optional(),
    ...camposPeriodoCobranza,
  })
  .superRefine(validarPeriodoCobranza);
export const pagosListaSchema = z.strictObject({
  datos: z.array(pagoRespuestaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const pagoIdSchema = z.strictObject({ id: idSchema });
export const metodosPagoListaSchema = z.strictObject({ datos: z.array(metodoPagoSchema).max(50) });
export type PagoRegistrarEntrada = z.infer<typeof pagoRegistrarEntradaSchema>;
export type PagoRespuesta = z.infer<typeof pagoRespuestaSchema>;
export type PagoDetalle = z.infer<typeof pagoDetalleSchema>;
export type PagosConsulta = z.infer<typeof pagosConsultaSchema>;
