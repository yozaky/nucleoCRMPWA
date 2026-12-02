import type { DatosAuditoria } from '../common/bitacora.service.js';

export const auditoriaDemo: DatosAuditoria = { ip_truncada: null, request_id: null };
export const ETAPA_TURNO_DEMO = 'Esperando el turno de carga para esta cuenta';
export const TIEMPO_CARGA_PRODUCCION_MS = 25 * 60_000;

export class ErrorDemo extends Error {}

export function moverFecha(fecha: string, dias: number): string {
  const dia = new Date(fecha + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}
