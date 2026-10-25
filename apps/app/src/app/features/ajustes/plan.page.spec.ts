import { expect, it } from 'vitest';
import { detalleUso, formatearUso } from './plan.page.js';

it('el uso conserva las seis posiciones decimales sin convertir a number', () => {
  expect(formatearUso('1234567890123456789.123456')).toBe('1,234,567,890,123,456,789.123456');
  expect(formatearUso('1.000000')).toBe('1');
  expect(formatearUso('0.000001')).toBe('0.000001');
});
it('el límite nulo y el cupo cero tienen estados explícitos', () => {
  expect(detalleUso('1000000000000000000', null)).toEqual({
    porcentaje: null,
    lleno: false,
    rebasado: false,
  });
  expect(detalleUso('0', 0)).toEqual({ porcentaje: 0, lleno: true, rebasado: false });
  expect(detalleUso('1', 0)).toEqual({ porcentaje: 100, lleno: true, rebasado: true });
});
it('la barra se acota a cien sin perder si se alcanzó o superó el límite', () => {
  expect(detalleUso('0.999999', 1)).toEqual({ porcentaje: 99, lleno: false, rebasado: false });
  expect(detalleUso('1.000000', 1)).toEqual({ porcentaje: 100, lleno: true, rebasado: false });
  expect(detalleUso('1.000001', 1)).toEqual({ porcentaje: 100, lleno: true, rebasado: true });
});
