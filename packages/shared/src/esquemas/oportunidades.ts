import { z } from 'zod';
import { idSchema, versionSchema, textoSchema } from './base.js';
import {
  oportunidadCrearSchema,
  oportunidadActualizarSchema,
  oportunidadSchema,
} from './crm-catalogo.js';
import { paginacionSchema } from './transversales.js';
export const oportunidadesConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  cliente_id: idSchema.optional(),
  etapa_id: idSchema.optional(),
  responsable_id: idSchema.optional(),
});
export const oportunidadCrearEntradaSchema = oportunidadCrearSchema.omit({ motivo_perdida: true });
// El padre es inmutable; los cambios de etapa tienen un comando separado.
export const oportunidadActualizarEntradaSchema = oportunidadActualizarSchema
  .omit({ cliente_id: true, etapa_id: true, motivo_perdida: true })
  .refine(
    (e) => Object.entries(e).some(([k, v]) => k !== 'version' && v !== undefined),
    'Indica al menos un cambio.',
  );
export const oportunidadesListaSchema = z.strictObject({
  datos: z.array(oportunidadSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type OportunidadCrearEntrada = z.infer<typeof oportunidadCrearEntradaSchema>;
export type OportunidadActualizarEntrada = z.infer<typeof oportunidadActualizarEntradaSchema>;
export type OportunidadesConsulta = z.infer<typeof oportunidadesConsultaSchema>;
export const oportunidadMoverSchema = z.strictObject({
  version: versionSchema,
  etapa_id: idSchema,
  motivo_perdida: textoSchema.trim().min(1).nullable().optional(),
});
export type OportunidadMover = z.infer<typeof oportunidadMoverSchema>;
export const oportunidadSyncActualizarSchema = oportunidadActualizarSchema
  .omit({ version: true, cliente_id: true, etapa_id: true, motivo_perdida: true })
  .refine((e) => Object.values(e).some((v) => v !== undefined), 'Indica al menos un cambio.');
export const oportunidadSyncMoverSchema = oportunidadMoverSchema.omit({ version: true });
export const oportunidadSyncEliminarSchema = z.strictObject({});
