import { z } from 'zod';
import { idSchema } from 'shared';

export const COLA_VERIFICAR_SALDOS = 'saldos_verificar';
export const LOTE_SALDOS = 100;
export const trabajoSaldosSchema = z.strictObject({
  empresa_id: idSchema,
  cursor: idSchema.optional(),
});
export interface ResultadoVerificacion {
  clientes: number;
  diferencias: number;
  cursor: string | null;
}
