import { expect, it } from 'vitest';
import { compararVersionesApp, esVersionApp } from './version-app.js';

it.each([
  ['0.0.0', '0.0.0', 0],
  ['1.10.0', '1.9.99', 1],
  ['2.0.0', '10.0.0', -1],
  ['1.2.3', '1.2.4', -1],
  ['999999.0.0', '999999.0.0', 0],
])('compara componentes enteros: %s contra %s', (primera, segunda, esperado) => {
  expect(compararVersionesApp(primera, segunda)).toBe(esperado);
});
it.each([
  '1.0',
  '01.0.0',
  'v1.0.0',
  '1.0.0-beta',
  '1.0.0+meta',
  '1.0.0\n',
  ' 1.0.0',
  '1000000.0.0',
  '1.0.0, 2.0.0',
  '',
  null,
  ['1.0.0'],
])('rechaza una versión ambigua o fuera del contrato: %s', (valor) => {
  expect(esVersionApp(valor)).toBe(false);
  if (typeof valor === 'string') expect(() => compararVersionesApp(valor, '1.0.0')).toThrow();
});
