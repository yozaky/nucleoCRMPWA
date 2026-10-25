import { fechaPagoSchema } from './esquemas/pagos.js';
import { zonaHorariaSchema } from './esquemas/base.js';
import { diasAvisoCobroSchema } from './esquemas/recordatorios-cobro.js';

export function fechaCalendarioEmpresa(instante: Date, zona: string): string {
  if (!Number.isFinite(instante.getTime())) throw new Error('El reloj de cobranza no es válido.');
  zonaHorariaSchema.parse(zona);
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instante);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value;
  return fechaPagoSchema.parse(
    `${parte('year')?.padStart(4, '0')}-${parte('month')}-${parte('day')}`,
  );
}
/** Trabaja con días documentales, nunca con la duración real entre dos medianoches. */
export function fechasVencimientoAviso(hoy: string, dias: readonly number[]): string[] {
  fechaPagoSchema.parse(hoy);
  diasAvisoCobroSchema.parse(dias);
  return dias
    .flatMap((desplazamiento) => {
      const fecha = new Date(hoy + 'T00:00:00Z');
      fecha.setUTCDate(fecha.getUTCDate() - desplazamiento);
      return fecha.getUTCFullYear() < 1 || fecha.getUTCFullYear() > 9999
        ? []
        : [fecha.toISOString().slice(0, 10)];
    })
    .sort();
}
export function tipoAvisoCobro(
  hoy: string,
  vencimiento: string,
  dias: readonly number[],
): 'antes' | 'vence_hoy' | 'vencida' | null {
  fechaPagoSchema.parse(hoy);
  fechaPagoSchema.parse(vencimiento);
  diasAvisoCobroSchema.parse(dias);
  const diferencia =
    (new Date(hoy + 'T00:00:00Z').getTime() - new Date(vencimiento + 'T00:00:00Z').getTime()) /
    86_400_000;
  return dias.includes(diferencia)
    ? diferencia < 0
      ? 'antes'
      : diferencia === 0
        ? 'vence_hoy'
        : 'vencida'
    : null;
}
