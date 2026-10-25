import { expect, it } from 'vitest';
import {
  fechaCalendarioEmpresa,
  fechasVencimientoAviso,
  tipoAvisoCobro,
} from './calendario-cobranza.js';
const dias = [-3, 0, 3, 7, 15];
it.each([
  ['2026-10-28', 'antes'],
  ['2026-10-25', 'vence_hoy'],
  ['2026-10-22', 'vencida'],
  ['2026-10-18', 'vencida'],
  ['2026-10-10', 'vencida'],
])('produce el aviso esperado para vencimiento %s', (v, t) => {
  expect(tipoAvisoCobro('2026-10-25', v, dias)).toBe(t);
});
it('no recupera días omitidos ni genera cuando se suspende el calendario', () => {
  expect(tipoAvisoCobro('2026-10-25', '2026-10-24', dias)).toBeNull();
  expect(fechasVencimientoAviso('2026-10-25', [])).toEqual([]);
});
it('respeta medianoche de la empresa y cambios de horario', () => {
  const d = new Date('2026-10-25T05:30:00Z');
  expect(fechaCalendarioEmpresa(d, 'America/Mexico_City')).toBe('2026-10-24');
  expect(fechaCalendarioEmpresa(d, 'America/Cancun')).toBe('2026-10-25');
  expect(fechaCalendarioEmpresa(new Date('2026-11-01T08:30:00Z'), 'America/Tijuana')).toBe(
    '2026-11-01',
  );
  expect(tipoAvisoCobro('2026-11-02', '2026-11-01', [1])).toBe('vencida');
});
it('incluye días bisiestos y acota las fechas extremas', () => {
  expect(fechasVencimientoAviso('2028-03-01', [1])).toEqual(['2028-02-29']);
  expect(fechasVencimientoAviso('2026-03-01', [1])).toEqual(['2026-02-28']);
  expect(fechasVencimientoAviso('0001-01-01', [1, 0])).toEqual(['0001-01-01']);
  expect(fechasVencimientoAviso('9999-12-31', [-1, 0])).toEqual(['9999-12-31']);
});
it('rechaza fechas, zonas y desplazamientos inválidos', () => {
  expect(() => fechaCalendarioEmpresa(new Date('inválida'), 'America/Mexico_City')).toThrow();
  expect(() => fechaCalendarioEmpresa(new Date(), 'Zona/inexistente')).toThrow();
  expect(() => fechasVencimientoAviso('2026-02-29', dias)).toThrow();
  expect(() => fechasVencimientoAviso('2026-10-25', [0, 0])).toThrow();
});
