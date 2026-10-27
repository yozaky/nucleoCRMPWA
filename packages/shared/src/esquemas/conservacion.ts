import { z } from 'zod';
import {
  idSchema,
  fechaSchema,
  fechaHoraSchema,
  versionSchema,
  zonaHorariaSchema,
} from './base.js';
export const conservacionEntradaSchema = z.strictObject({
  cliente_version: versionSchema,
  version: versionSchema.nullable(),
  fecha: fechaSchema,
  motivo: z.string().trim().min(10).max(2000),
  revision_confirmada: z.literal(true),
});
export const conservacionCancelarSchema = z.strictObject({ version: versionSchema });
export const conservacionRespuestaSchema = z.strictObject({
  cliente: z.strictObject({
    id: idSchema,
    nombre: z.string().min(1).max(200),
    version: versionSchema,
    bloqueado_en: fechaHoraSchema.nullable(),
    anonimizado_en: fechaHoraSchema.nullable(),
  }),
  zona_horaria: zonaHorariaSchema,
  programacion: z
    .strictObject({
      id: idSchema,
      version: versionSchema,
      fecha: fechaSchema,
      motivo: z.string().min(10).max(2000),
      estado: z.enum(['programada', 'cancelada', 'ejecutada']),
      revisada_en: fechaHoraSchema,
      ejecutada_en: fechaHoraSchema.nullable(),
    })
    .nullable(),
});
export type ConservacionEntrada = z.infer<typeof conservacionEntradaSchema>;
