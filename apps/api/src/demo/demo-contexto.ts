import type { DatosAuditoria } from '../common/bitacora.service.js';

export const auditoriaDemo: DatosAuditoria = { ip_truncada: null, request_id: null };
export const ETAPA_TURNO_DEMO = 'Esperando el turno de carga para esta cuenta';
export const TIEMPO_CARGA_PRODUCCION_MS = 25 * 60_000;

export type ConteoDemo = { procesados: number; total: number };
export type InformarDemo = (etapa: string, porcentaje: number, conteo?: ConteoDemo) => void;
export type AvanzarDemo = (procesados: number, total: number) => void;

export function iniciarEtapaDemo(
  informar: InformarDemo | undefined,
  etapa: string,
  desde: number,
  hasta: number,
): AvanzarDemo | undefined {
  if (!informar) return;
  informar(etapa, desde);
  return (procesados, total) => {
    const porcentaje = Math.floor(desde + ((hasta - desde) * procesados) / total);
    informar(etapa, porcentaje, { procesados, total });
  };
}

export class ErrorDemo extends Error {}

export function moverFecha(fecha: string, dias: number): string {
  const dia = new Date(fecha + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}
