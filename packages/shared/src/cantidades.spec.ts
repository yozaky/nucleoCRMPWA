import { expect, it } from 'vitest';
import { compararCantidades, formatearCantidad } from './cantidades.js';
it('presenta milésimas y extremos sin perder precisión ni fabricar fracciones', () => {
  for (const [valor, esperado] of [
    ['0', '0'],
    ['-0.000', '0'],
    ['0.001', '0.001'],
    ['1.500', '1.5'],
    ['-99999999999.999', '-99,999,999,999.999'],
    ['1234.010', '1,234.01'],
  ])
    expect(formatearCantidad(valor!)).toBe(esperado);
});
it('ordena cantidades y rechaza notación, exceso y valores que no son decimales del dominio', () => {
  expect(compararCantidades('0.001', '0')).toBe(1);
  expect(compararCantidades('-0.001', '0')).toBe(-1);
  expect(compararCantidades('1.000', '1')).toBe(0);
  for (const valor of ['1e3', '1.0001', 'NaN', 'Infinity', '100000000000'])
    expect(() => formatearCantidad(valor)).toThrow();
});
