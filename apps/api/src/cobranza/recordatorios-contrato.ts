import { z } from 'zod';
import { idSchema, fechaPagoSchema } from 'shared';
export const COLA_RECORDATORIOS_COBRO = 'cobranza_recordatorios';
export const LOTE_RECORDATORIOS = 100;
export const trabajoRecordatoriosSchema = z.strictObject({
  empresa_id: idSchema,
  fecha: fechaPagoSchema,
  cursor: idSchema.optional(),
});
export interface ResultadoRecordatorios {
  revisadas: number;
  creadas: number;
  cursor: string | null;
}
