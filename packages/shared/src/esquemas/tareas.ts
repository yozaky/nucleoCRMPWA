import { z } from 'zod';
import { idSchema, versionSchema } from './base.js';
import { tareaCrearSchema, tareaActualizarSchema, tareaSchema } from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';
export const tareasConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  mias: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  vence: z.enum(['hoy', 'vencidas']).optional(),
  estado: z.enum(['pendiente', 'hecha', 'cancelada']).optional(),
});
export const tareaCrearEntradaSchema = tareaCrearSchema;
export const tareaActualizarEntradaSchema = tareaActualizarSchema
  .omit({ cliente_id: true, oportunidad_id: true })
  .refine(
    (e) => Object.entries(e).some(([k, v]) => k !== 'version' && v !== undefined),
    'Indica al menos un cambio.',
  );
export const tareaCompletarSchema = z.strictObject({ version: versionSchema });
export const tareasListaSchema = z.strictObject({
  datos: z.array(tareaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type TareasConsulta = z.infer<typeof tareasConsultaSchema>;
export type TareaCrearEntrada = z.infer<typeof tareaCrearEntradaSchema>;
export type TareaActualizarEntrada = z.infer<typeof tareaActualizarEntradaSchema>;
