import { z } from 'zod';
import { fechaHoraSchema, idSchema, textoSchema } from './base.js';
import { actividadSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';
export const actividadCrearSchema = z.strictObject({
  tipo: z.enum(['llamada', 'whatsapp', 'correo', 'visita']),
  resumen: textoSchema.trim().min(1),
});
export const lineaTiempoConsultaSchema = paginacionSchema
  .omit({ q: true })
  .extend({ cursor: z.string().min(1).max(512).optional() });
export const actividadPosicionSchema = z.strictObject({ fecha: fechaHoraSchema, id: idSchema });
export const lineaTiempoRespuestaSchema = z.strictObject({
  datos: z.array(actividadSchema).max(50),
  siguiente_cursor: z.string().min(1).max(512).nullable(),
});
export type ActividadCrear = z.infer<typeof actividadCrearSchema>;
export type LineaTiempoConsulta = z.infer<typeof lineaTiempoConsultaSchema>;
export const actividadSyncCrearSchema = actividadCrearSchema.extend({ cliente_id: idSchema });
