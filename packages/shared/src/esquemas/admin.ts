import { z } from 'zod';
import { PLANES } from '../constantes.js';
import { idSchema, fechaHoraSchema } from './base.js';

/** Cobertura opcional que pueden registrar la API y la consola. */
export const coberturaPlanManualSchema = z
  .strictObject({
    plan_clave: z.enum(PLANES),
    periodo_actual_fin: fechaHoraSchema.optional(),
    gracia_hasta: fechaHoraSchema.optional(),
  })
  .superRefine((entrada, contexto) => {
    const { plan_clave, periodo_actual_fin, gracia_hasta } = entrada;
    if (plan_clave === 'gratis' && (periodo_actual_fin || gracia_hasta)) {
      contexto.addIssue({
        code: 'custom',
        path: [periodo_actual_fin ? 'periodo_actual_fin' : 'gracia_hasta'],
        message: 'El plan Gratis no admite fechas de cobertura.',
      });
    } else if (
      gracia_hasta &&
      (!periodo_actual_fin || Date.parse(gracia_hasta) <= Date.parse(periodo_actual_fin))
    ) {
      contexto.addIssue({
        code: 'custom',
        path: ['gracia_hasta'],
        message: 'La gracia requiere un fin de periodo y debe terminar después de él.',
      });
    }
  });

/** Petición de cambio de plan reservada a un operador de Núcleo. */
export const adminCambiarPlanSchema = coberturaPlanManualSchema.safeExtend({
  empresa_id: idSchema,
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
