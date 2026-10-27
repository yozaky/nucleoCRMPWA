import { describe, it, expect } from 'vitest';
import { fechaLimiteArco, sumarDiasHabilesArco, PLAZO_ARCO_DIAS } from './calendario-arco.js';
describe('calendario operativo ARCO', () => {
  it('cuenta desde el siguiente día y excluye fines de semana', () => {
    expect(PLAZO_ARCO_DIAS).toBe(20);
    expect(sumarDiasHabilesArco('2026-10-23')).toBe('2026-11-20');
    expect(sumarDiasHabilesArco('2026-10-24', 1)).toBe('2026-10-26');
  });
  it('permite excluir días revisados sin contar duplicados', () => {
    expect(sumarDiasHabilesArco('2026-10-23', 1, ['2026-10-26', '2026-10-26'])).toBe('2026-10-27');
  });
  it('usa el día de la empresa, incluidos cambios de año y febrero bisiesto', () => {
    expect(fechaLimiteArco(new Date('2026-10-24T01:00:00Z'), 'America/Tijuana')).toBe('2026-11-20');
    expect(sumarDiasHabilesArco('2024-02-28', 1)).toBe('2024-02-29');
    expect(sumarDiasHabilesArco('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('rechaza fechas y rangos inválidos', () => {
    for (const dias of [0, -1, 1.5, 41])
      expect(() => sumarDiasHabilesArco('2026-01-01', dias)).toThrow();
    expect(() => sumarDiasHabilesArco('2026-02-30')).toThrow();
    expect(() => sumarDiasHabilesArco('9999-12-31')).toThrow();
    expect(() => fechaLimiteArco(new Date('inválida'), 'America/Mexico_City')).toThrow();
  });
});
