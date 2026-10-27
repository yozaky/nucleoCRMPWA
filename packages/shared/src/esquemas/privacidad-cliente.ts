import { z } from 'zod';
import {
  fechaHoraSchema,
  idSchema,
  nombreSchema,
  versionSchema,
  zonaHorariaSchema,
} from './base.js';
import { consentimientoSchema, paginacionSchema } from './transversales.js';
export const consentimientoClienteEntradaSchema = z.strictObject({
  cliente_version: versionSchema,
  finalidad: consentimientoSchema.shape.finalidad,
  otorgado: z.boolean(),
  aviso_version_id: idSchema,
  medio: consentimientoSchema.shape.medio,
});
export const consentimientoClienteRevocarSchema = z.strictObject({
  cliente_version: versionSchema,
  version: versionSchema,
});
export const entregaAvisoEntradaSchema = z.strictObject({
  version: versionSchema,
  aviso_version_id: idSchema,
  medio: consentimientoSchema.shape.medio,
});
export const oposicionClienteEntradaSchema = z.strictObject({ version: versionSchema });
export const revocarFinalidadClienteSchema = z.strictObject({
  version: versionSchema,
  finalidad: consentimientoSchema.shape.finalidad,
});
export const privacidadClienteConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
});
export const consentimientoClienteRespuestaSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  finalidad: consentimientoSchema.shape.finalidad,
  otorgado: z.boolean(),
  aviso_version_id: idSchema,
  aviso_version: z.string().min(1).max(80),
  medio: consentimientoSchema.shape.medio,
  otorgado_en: fechaHoraSchema,
  revocado_en: fechaHoraSchema.nullable(),
});
export const privacidadClienteRespuestaSchema = z.strictObject({
  cliente: z.strictObject({
    id: idSchema,
    nombre: nombreSchema,
    version: versionSchema,
    acepta_contacto: z.boolean(),
    aviso_entregado_en: fechaHoraSchema.nullable(),
    bloqueado_en: fechaHoraSchema.nullable(),
    anonimizado_en: fechaHoraSchema.nullable(),
  }),
  zona_horaria: zonaHorariaSchema,
  aviso_vigente: z
    .strictObject({
      id: idSchema,
      version: z.string().min(1).max(80),
      publicacion_id: idSchema,
      borrador: z.literal(true),
    })
    .nullable(),
  ultima_entrega: z
    .strictObject({
      id: idSchema,
      aviso_version_id: idSchema,
      aviso_version: z.string().min(1).max(80),
      medio: consentimientoSchema.shape.medio,
      entregado_en: fechaHoraSchema,
    })
    .nullable(),
  actuales: z.array(consentimientoClienteRespuestaSchema).max(3),
  historial: z.strictObject({
    datos: z.array(consentimientoClienteRespuestaSchema).max(50),
    siguiente_cursor: idSchema.nullable(),
  }),
});
export type PrivacidadClienteRespuesta = z.infer<typeof privacidadClienteRespuestaSchema>;
export type ConsentimientoClienteEntrada = z.infer<typeof consentimientoClienteEntradaSchema>;
export type ConsentimientoClienteRespuesta = z.infer<typeof consentimientoClienteRespuestaSchema>;
