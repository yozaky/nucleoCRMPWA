import { fechaSchema } from './esquemas/base.js';
import { fechaCalendarioEmpresa } from './calendario-cobranza.js';

export const PLAZO_ARCO_DIAS = 20;
/** Fecha operativa: excluye fines de semana y fechas declaradas; requiere revisión del negocio. */
export function sumarDiasHabilesArco(
  desde: string,
  dias = PLAZO_ARCO_DIAS,
  noLaborables: readonly string[] = [],
) {
  fechaSchema.parse(desde);
  if (!Number.isInteger(dias) || dias < 1 || dias > 40 || noLaborables.length > 366)
    throw new Error('El calendario ARCO no es válido.');
  const excluidos = new Set(noLaborables.map((f) => fechaSchema.parse(f)));
  const fecha = new Date(desde + 'T00:00:00Z');
  let restantes = dias;
  while (restantes) {
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    if (fecha.getUTCFullYear() > 9999) throw new Error('El plazo excede el calendario admitido.');
    if (![0, 6].includes(fecha.getUTCDay()) && !excluidos.has(fecha.toISOString().slice(0, 10)))
      restantes--;
  }
  return fecha.toISOString().slice(0, 10);
}
export function fechaLimiteArco(
  recepcion: Date,
  zona: string,
  noLaborables: readonly string[] = [],
) {
  return sumarDiasHabilesArco(
    fechaCalendarioEmpresa(recepcion, zona),
    PLAZO_ARCO_DIAS,
    noLaborables,
  );
}
