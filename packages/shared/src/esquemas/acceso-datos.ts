import { z } from 'zod';
import {
  fechaHoraSchema,
  fechaSchema,
  idSchema,
  importeConSignoSchema,
  importeSchema,
  zonaHorariaSchema,
} from './base.js';
import { consentimientoClienteRespuestaSchema } from './privacidad-cliente.js';
export const accesoDatosEntradaSchema = z
  .strictObject({
    solicitud_id: idSchema,
    fecha_desde: fechaSchema.optional(),
    fecha_hasta: fechaSchema.optional(),
  })
  .refine(
    (v) => !v.fecha_desde || !v.fecha_hasta || v.fecha_desde <= v.fecha_hasta,
    'Revisa el periodo.',
  );
const texto = z.string().max(1000).nullable();
export const accesoDatosRespuestaSchema = z.strictObject({
  formato: z.literal(1),
  generado_en: fechaHoraSchema,
  solicitud_id: idSchema,
  empresa: z.string().max(200),
  zona_horaria: zonaHorariaSchema,
  periodo: z.strictObject({
    fecha_desde: fechaSchema.nullable(),
    fecha_hasta: fechaSchema.nullable(),
  }),
  cliente: z.strictObject({
    id: idSchema,
    tipo: z.string().max(40),
    nombre: z.string().max(200),
    razon_social: texto,
    rfc: texto,
    regimen_fiscal: texto,
    cp_fiscal: texto,
    correo: texto,
    telefono: texto,
    whatsapp: texto,
    dias_credito: z.int().nonnegative(),
    limite_credito: importeSchema.nullable(),
    saldo: importeConSignoSchema,
    acepta_contacto: z.boolean(),
    aviso_entregado_en: fechaHoraSchema.nullable(),
    bloqueado_en: fechaHoraSchema.nullable(),
    anonimizado_en: fechaHoraSchema.nullable(),
  }),
  direcciones: z
    .array(
      z.strictObject({
        tipo: z.string().max(40),
        calle: z.string().max(500),
        num_exterior: texto,
        num_interior: texto,
        colonia: texto,
        municipio: texto,
        estado: texto,
        cp: texto,
      }),
    )
    .max(2000),
  documentos: z
    .array(
      z.strictObject({
        tipo: z.enum(['cotizacion', 'pedido', 'nota_venta']),
        folio: z.string().max(80),
        estado: z.string().max(40),
        fecha: fechaSchema,
        total: importeSchema,
        saldo: importeConSignoSchema.nullable(),
      }),
    )
    .max(2000),
  pagos: z
    .array(
      z.strictObject({
        folio: z.string().max(80),
        estado: z.string().max(40),
        fecha: fechaSchema,
        monto: importeSchema,
      }),
    )
    .max(2000),
  consentimientos: z.array(consentimientoClienteRespuestaSchema).max(2000),
  entregas: z
    .array(
      z.strictObject({
        fecha: fechaHoraSchema,
        medio: z.string().max(40),
        aviso_version: z.string().max(80),
      }),
    )
    .max(2000),
  exclusiones: z.array(z.string().max(1000)).max(10),
});
export type AccesoDatosEntrada = z.infer<typeof accesoDatosEntradaSchema>;
export type AccesoDatosRespuesta = z.infer<typeof accesoDatosRespuestaSchema>;
