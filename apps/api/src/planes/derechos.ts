import { CAPACIDADES, ESTADOS_SUSCRIPCION, LIMITES } from 'shared';
import type { Capacidad, Limite } from 'shared';
import { z } from 'zod';

const estadoSchema = z.enum(ESTADOS_SUSCRIPCION);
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

interface PeriodoSuscripcion {
  estado: string;
  periodo_actual_fin: Date | null;
  gracia_hasta: Date | null;
  cancelar_al_final: boolean;
}

/** Deriva el acceso por fecha sin escribir ni depender de que un trabajo diario haya corrido. */
export function resolverVigencia(suscripcion: PeriodoSuscripcion, ahora: Date) {
  let estado = estadoSchema.parse(suscripcion.estado);
  const fin = suscripcion.periodo_actual_fin;
  const gracia = suscripcion.gracia_hasta;
  if (estado === 'en_gracia') {
    if (!gracia || gracia <= ahora) estado = 'vencida';
  } else if (estado === 'activa' || estado === 'prueba') {
    if ((fin && fin <= ahora) || (estado === 'prueba' && !fin)) {
      if (suscripcion.cancelar_al_final && fin) estado = 'cancelada';
      else estado = gracia && gracia > ahora ? 'en_gracia' : 'vencida';
    }
  }
  const modo =
    estado === 'cancelada' ? 'exportacion' : estado === 'vencida' ? 'lectura' : 'escritura';
  return { estado_efectivo: estado, modo } as const;
}

export function regresoAGratis(
  suscripcion: PeriodoSuscripcion,
  planContratado: string,
  ahora: Date,
  vigencia = resolverVigencia(suscripcion, ahora),
): boolean {
  const fin =
    suscripcion.periodo_actual_fin ??
    (suscripcion.estado === 'en_gracia' ? suscripcion.gracia_hasta : null);
  return (
    planContratado !== 'gratis' &&
    suscripcion.estado !== 'prueba' &&
    fin !== null &&
    fin <= ahora &&
    vigencia.modo !== 'escritura' &&
    (vigencia.estado_efectivo === 'cancelada' ||
      !suscripcion.gracia_hasta ||
      suscripcion.gracia_hasta <= ahora)
  );
}
