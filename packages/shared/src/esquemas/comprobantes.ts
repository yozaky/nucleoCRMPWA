import { z } from 'zod';
import { idSchema } from './base.js';
import { archivoSchema } from './transversales.js';
export const comprobanteCargaSchema = z.strictObject({ cliente_id: idSchema });
export const comprobanteRespuestaSchema = archivoSchema.extend({
  categoria: z.literal('comprobante'),
  mime: z.enum(['application/pdf', 'image/webp']),
});
