import { expect, it } from 'vitest';
import { graficaVentasPanel } from './grafica-panel.js';
it('escala importes con centavos sin convertir dinero a flotantes', () => {
  const g = graficaVentasPanel({
    mes_actual: '4.00',
    mes_anterior: '0.00',
    variacion_pct: null,
    serie: [
      { fecha: '2026-10-01', total: '1.00' },
      { fecha: '2026-10-02', total: '3.00' },
    ],
  });
  expect(g.puntos).toBe('2.00,20.67 98.00,2.00');
  expect(g.maximo).toBe('3.00');
});
it('conserva importes grandes y centavos en extremos de la escala', () => {
  const g = graficaVentasPanel({
    mes_actual: '10000000000000000.00',
    mes_anterior: '0.00',
    variacion_pct: null,
    serie: [
      { fecha: '2026-10-01', total: '9999999999999999.99' },
      { fecha: '2026-10-02', total: '0.01' },
    ],
  });
  expect(g.maximo).toBe('9999999999999999.99');
  expect(g.puntos).toBe('2.00,2.00 98.00,30.00');
});
it('un solo día tiene un punto visible y cero ventas no inventa altura', () => {
  expect(
    graficaVentasPanel({
      mes_actual: '1.01',
      mes_anterior: '0.00',
      variacion_pct: null,
      serie: [{ fecha: '2026-10-01', total: '1.01' }],
    }).ultimo,
  ).toEqual({ x: '50.00', y: '2.00' });
  expect(
    graficaVentasPanel({
      mes_actual: '0.00',
      mes_anterior: '0.00',
      variacion_pct: null,
      serie: [{ fecha: '2026-10-01', total: '0.00' }],
    }).sin_ventas,
  ).toBe(true);
});
