import { z } from 'zod';
import { idSchema } from 'shared';

export const COLA_VENCER_COTIZACIONES = 'cotizaciones_vencer';
export const LOTE_VENCIMIENTO = 200;
export const trabajoVencimientoSchema = z.strictObject({ empresa_id: idSchema });
