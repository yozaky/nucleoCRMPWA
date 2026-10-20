import { z } from 'zod';
import { idSchema, nombreSchema, versionSchema, enteroSchema } from './base.js';
import { pipelineEtapaSchema } from './crm-catalogo.js';

export const etapasRespuestaSchema = z.strictObject({
  datos: z.array(pipelineEtapaSchema).max(50),
});
export const etapasActualizarSchema = z
  .strictObject({
    etapas: z
      .array(
        z.strictObject({
          id: idSchema,
          version: versionSchema,
          nombre: nombreSchema,
          orden: enteroSchema,
          probabilidad: z.int().min(0).max(100),
        }),
      )
      .min(1)
      .max(50),
  })
  .refine(
    ({ etapas }) => new Set(etapas.map((e) => e.id)).size === etapas.length,
    'No repitas etapas.',
  );
export type EtapasActualizar = z.infer<typeof etapasActualizarSchema>;
