import { expect, it } from 'vitest';
import type { PanelResumen } from 'shared';
import { avisoCopiaPanel, sinActividadPanel } from './estado-panel.js';
const r: PanelResumen = {
  generado_en: '2026-10-26T12:00:00Z',
  vigente_hasta: '2026-10-26T12:02:00Z',
  fecha_corte: '2026-10-26',
  zona_horaria: 'America/Mexico_City',
  alcance: 'todos',
  periodo: {
    inicio_mes: '2026-10-01',
    inicio_mes_anterior: '2026-09-01',
    fin_mes_anterior: '2026-09-30',
  },
  ventas: null,
  cobranza: { pendiente: '0.00', vencida: '0.00' },
  cotizaciones: null,
  inventario: null,
  tareas: null,
};
it.each([
  [true, '2026-10-26T12:01:59Z', ''],
  [true, '2026-10-26T12:02:00Z', 'La copia necesita actualizarse'],
  [false, '2026-10-26T12:01:00Z', 'Sin conexión. Se muestra la última descarga.'],
  [false, '2026-10-26T12:03:00Z', 'necesita actualizarse'],
])('fecha y conexión determinan el aviso: %s %s', (conectado, fecha, texto) => {
  expect(avisoCopiaPanel(r, conectado, Date.parse(fecha))).toContain(texto);
});
it('un indicador no disponible no se presenta como actividad cero', () => {
  expect(sinActividadPanel({ ...r, cobranza: null })).toBe(false);
  expect(sinActividadPanel(r)).toBe(true);
});
it('un centavo de deuda o una tarea evitan anunciar el estado vacío', () => {
  expect(sinActividadPanel({ ...r, cobranza: { pendiente: '0.01', vencida: '0.00' } })).toBe(false);
  expect(sinActividadPanel({ ...r, tareas: { hoy: 1, alcance: 'todos' } })).toBe(false);
});
