import { expect, it } from 'vitest';
import { diaEnZona, fechaEnZona } from './crm-fechas.js';
it('usa medianoche de empresa aunque en UTC ya sea mañana', () => {
  expect(diaEnZona('2026-10-21T02:00:00Z', 'America/Mexico_City')).toBe('2026-10-20');
  expect(fechaEnZona('2026-10-20T20:00', 'America/Mexico_City')).toBe('2026-10-21T02:00:00.000Z');
  expect(fechaEnZona('', 'America/Mexico_City')).toBeNull();
});
it('rechaza hora inexistente y fechas inválidas', () => {
  expect(() => fechaEnZona('2026-03-08T02:30', 'America/New_York')).toThrow('no existe');
  expect(() => fechaEnZona('2026-02-30T10:00', 'UTC')).toThrow('no existe');
  expect(() => fechaEnZona('sin fecha', 'UTC')).toThrow('Revisa');
});
