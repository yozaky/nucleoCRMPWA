import { z } from 'zod';
import { PLANES } from '../constantes.js';
import { idSchema, fechaHoraSchema } from './base.js';

/**
 * Petición para cambiar el plan de una empresa.
 * Solo un operador de sistema puede ejecutar esta acción.
 * No borra datos al bajar de plan: los módulos se desactivan pero los registros permanecen.
 */
export const adminCambiarPlanSchema = z.strictObject({
  empresa_id: idSchema,
  plan_clave: z.enum(PLANES),
  motivo: z.string().trim().min(1).max(2000),
});

export type AdminCambiarPlan = z.infer<typeof adminCambiarPlanSchema>;

/**
 * Respuesta tras un cambio de plan exitoso.
 * Incluye la clave del plan anterior y la nueva, además de las capacidades y
 * límites efectivos resultantes, para que el operador pueda verificar el cambio.
 */
export const adminCambiarPlanRespuestaSchema = z.strictObject({
  empresa_id: idSchema,
  suscripcion_id: idSchema,
  plan_anterior: z.enum(PLANES),
  plan_nuevo: z.enum(PLANES),
  capacidades: z.array(z.string().min(1).max(80)),
  limites: z.record(z.string().min(1).max(80), z.int().nullable()),
  cambiado_en: fechaHoraSchema,
});

export type AdminCambiarPlanRespuesta = z.infer<typeof adminCambiarPlanRespuestaSchema>;
