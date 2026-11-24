import { CAPACIDADES, LIMITES } from 'shared';
import type { Capacidad, Limite } from 'shared';
import { z } from 'zod';

const limitesSchema = z.strictObject({
  usuarios: z.int().min(0).max(2_147_483_647).nullable(),
  clientes: z.int().min(0).max(2_147_483_647).nullable(),
  productos: z.int().min(0).max(2_147_483_647).nullable(),
  archivos_mb: z.int().min(0).max(2_147_483_647).nullable(),
});
const ajusteSchema = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('capacidad'),
    clave: z.enum(CAPACIDADES),
    valor: z.union([z.literal(0), z.literal(1)]),
  }),
  z.strictObject({
    tipo: z.literal('limite'),
    clave: z.enum(LIMITES),
    valor: z.int().min(0).max(2_147_483_647).nullable(),
  }),
]);

export interface DerechosPlan {
  capacidades: Capacidad[];
  limites: Record<Limite, number | null>;
}

/** Los ajustes vigentes se reciben del más antiguo al más reciente; el último sustituye. */
export function aplicarAjustes(
  capacidades: readonly string[],
  limites: Record<Limite, number | null>,
  ajustes: readonly { tipo: string; clave: string; valor: number | null }[],
): DerechosPlan {
  const activas = new Set(z.array(z.enum(CAPACIDADES)).parse(capacidades));
  const efectivos = limitesSchema.parse(limites);
  for (const entrada of ajustes) {
    const ajuste = ajusteSchema.parse(entrada);
    if (ajuste.tipo === 'capacidad') {
      if (ajuste.valor === 1) activas.add(ajuste.clave);
      else activas.delete(ajuste.clave);
    } else efectivos[ajuste.clave] = ajuste.valor;
  }
  return { capacidades: CAPACIDADES.filter((clave) => activas.has(clave)), limites: efectivos };
}

export { regresoAGratis, resolverVigencia } from 'shared';
