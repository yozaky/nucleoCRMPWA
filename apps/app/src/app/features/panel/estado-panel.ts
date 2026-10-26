import { compararImportes, type PanelResumen } from 'shared';
export function avisoCopiaPanel(r: PanelResumen, conectado: boolean, ahora = Date.now()) {
  const vencida = Date.parse(r.vigente_hasta) <= ahora;
  if (!conectado)
    return vencida
      ? 'Sin conexión. Se muestra la última descarga y necesita actualizarse.'
      : 'Sin conexión. Se muestra la última descarga.';
  return vencida ? 'La copia necesita actualizarse. Toca Actualizar panel.' : '';
}
export function sinActividadPanel(r: PanelResumen) {
  const disponibles = [r.ventas, r.cobranza, r.cotizaciones, r.inventario, r.tareas].some(
    (v) => v !== null,
  );
  const positivo = (v: string) => compararImportes(v, '0') > 0;
  return (
    disponibles &&
    !(r.ventas && (positivo(r.ventas.mes_actual) || positivo(r.ventas.mes_anterior))) &&
    !(r.cobranza && positivo(r.cobranza.pendiente)) &&
    !(r.cotizaciones && (r.cotizaciones.abiertas > 0 || r.cotizaciones.evaluadas_mes > 0)) &&
    !(r.inventario && r.inventario.bajo_minimo > 0) &&
    !(r.tareas && r.tareas.hoy > 0)
  );
}
