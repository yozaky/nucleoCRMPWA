import { z } from 'zod';
import { CODIGOS_ERROR } from '../constantes.js';

/** Aislado del dominio para que los interceptores no descarguen sus validadores. */
export const problemDetailsSchema = z.strictObject({
  type: z.string().min(1).max(2048),
  title: z.string().min(1).max(200),
  status: z.int().min(400).max(599),
  detail: z.string().min(1).max(2000),
  instance: z.string().max(2048).optional(),
  code: z.enum(CODIGOS_ERROR),
  limite: z.string().max(80).optional(),
  usado: z.int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  maximo: z.int().min(0).max(2_147_483_647).nullable().optional(),
});
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
