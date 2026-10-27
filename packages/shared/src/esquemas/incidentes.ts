import { z } from 'zod';
import { idSchema, fechaHoraSchema, versionSchema } from './base.js';
import { paginacionSchema } from './transversales.js';
const severidad = z.enum(['baja', 'media', 'alta']),
  estado = z.enum(['abierto', 'contenido', 'cerrado']);
export const incidenteCrearSchema = z.strictObject({
  id: idSchema,
  descripcion: z.string().trim().min(10).max(10000),
  severidad,
  detectado_en: fechaHoraSchema,
});
export const incidenteActualizarSchema = z
  .strictObject({
    version: versionSchema,
    estado,
    severidad,
    acciones: z.string().trim().min(10).max(10000),
    notificado_en: fechaHoraSchema.nullable(),
    notificacion_confirmada: z.literal(true).optional(),
  })
  .refine(
    (v) => v.notificado_en === null || v.notificacion_confirmada === true,
    'Confirma que la notificación ya se realizó por un medio externo.',
  );
export const incidenteConsultaSchema = paginacionSchema
  .pick({ limit: true })
  .extend({ cursor: idSchema.optional(), estado: estado.optional() });
export const incidenteResumenSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  severidad,
  estado,
  detectado_en: fechaHoraSchema,
  creado_en: fechaHoraSchema,
});
export const incidenteDetalleSchema = incidenteResumenSchema.extend({
  descripcion: z.string().min(10).max(10000),
  acciones: z.string().max(10000).nullable(),
  notificado_en: fechaHoraSchema.nullable(),
});
export const incidenteListaSchema = z.strictObject({
  datos: z.array(incidenteResumenSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type IncidenteCrear = z.infer<typeof incidenteCrearSchema>;
export type IncidenteActualizar = z.infer<typeof incidenteActualizarSchema>;
export type IncidenteConsulta = z.infer<typeof incidenteConsultaSchema>;
