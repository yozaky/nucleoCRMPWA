import { expect, it } from 'vitest';
import { calendarioPanel } from './calendario-panel.js';
it.each([
  ['2026-01-01T01:00:00Z', 'America/Mexico_City', '2025-12-31', '2025-11-01', '2025-11-30', 31],
  ['2026-01-01T08:00:00Z', 'America/Mexico_City', '2026-01-01', '2025-12-01', '2025-12-31', 1],
  ['2024-03-01T12:00:00Z', 'America/Mexico_City', '2024-03-01', '2024-02-01', '2024-02-29', 1],
  ['2025-03-31T12:00:00Z', 'America/Mexico_City', '2025-03-31', '2025-02-01', '2025-02-28', 31],
  ['2026-11-01T06:30:00Z', 'America/Tijuana', '2026-10-31', '2026-09-01', '2026-09-30', 31],
  ['2026-11-01T08:30:00Z', 'America/Tijuana', '2026-11-01', '2026-10-01', '2026-10-31', 1],
])('calendario %s en %s', (instante, zona, hoy, inicio, fin, dias) => {
  const c = calendarioPanel(new Date(instante), zona);
  expect(c.fecha_corte).toBe(hoy);
  expect(c.periodo.inicio_mes_anterior).toBe(inicio);
  expect(c.periodo.fin_mes_anterior).toBe(fin);
  expect(c.dias).toHaveLength(dias);
  expect(c.dias.at(-1)).toBe(hoy);
  expect(c.dias[0]).toBe(c.periodo.inicio_mes);
});
it('rechaza un reloj inválido, una zona inventada y un mes fuera de rango', () => {
  expect(() => calendarioPanel(new Date('incorrecta'), 'UTC')).toThrow();
  expect(() => calendarioPanel(new Date(), 'zona inexistente')).toThrow();
  expect(() => calendarioPanel(new Date('0001-01-01T12:00:00Z'), 'UTC')).toThrow();
});
