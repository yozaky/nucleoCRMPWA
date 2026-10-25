import { z } from 'zod';
import { idSchema } from 'shared';
export const COLA_VERIFICAR_INVENTARIO = 'inventario_verificar';
export const LOTE_INVENTARIO = 100;
export const trabajoInventarioSchema = z.strictObject({
  empresa_id: idSchema,
  cursor: idSchema.optional(),
});
export interface ResultadoVerificacionInventario {
  productos: number;
  diferencias: number;
  cursor: string | null;
}
