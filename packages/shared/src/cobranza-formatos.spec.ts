import { it, expect } from 'vitest';
import { compararImportesAgregados } from './formatos.js';
it('ordena agregados de dieciocho cifras y negativos conservando los centavos', () => {
  expect(compararImportesAgregados('999999999999999999.99', '999999999999999999.98')).toBe(1);
  expect(compararImportesAgregados('-0.01', '0.00')).toBe(-1);
  expect(compararImportesAgregados('1.0', '1.00')).toBe(0);
  expect(() => compararImportesAgregados('1e12', '0')).toThrow();
});
