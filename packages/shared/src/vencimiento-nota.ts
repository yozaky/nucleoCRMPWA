import { z } from 'zod';
import { fechaSchema } from './esquemas/base.js';
/** Las fechas documentales son días de calendario; el plazo de crédito es un entero. */
export function vencimientoNota(
  fecha: string,
  condicion: 'contado' | 'credito',
  dias: number,
): string {
  fechaSchema.parse(fecha);
  z.enum(['contado', 'credito']).parse(condicion);
  z.int().min(0).max(2_147_483_647).parse(dias);
  if (fecha.startsWith('0000-')) throw new Error('Usa una fecha a partir del año 1.');
  const d = new Date(fecha + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + (condicion === 'credito' ? dias : 0));
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() > 9999)
    throw new Error('El vencimiento excede el año máximo.');
  return d.toISOString().slice(0, 10);
}
