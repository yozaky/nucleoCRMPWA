import { expect, it } from 'vitest';
import { compararImportes } from './formatos.js';

it.each([
  ['999999999999.98', '999999999999.99', -1],
  ['-25.00', '-100.00', 1],
  ['1.20', '1.2', 0],
  ['-0.00', '0', 0],
] as const)('ordena %s frente a %s sin convertir dinero a number', (a, b, resultado) => {
  expect(compararImportes(a, b)).toBe(resultado);
  expect(compararImportes(b, a)).toBe(resultado === 0 ? 0 : -resultado);
});
it.each(['NaN', '1e3', '1.001', '1000000000000'])(
  'rechaza %s en cualquiera de las columnas',
  (valor) => {
    expect(() => compararImportes(valor, '0')).toThrow();
    expect(() => compararImportes('0', valor)).toThrow();
  },
);
