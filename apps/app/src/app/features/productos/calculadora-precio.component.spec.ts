import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it } from 'vitest';
import { CalculadoraPrecioComponent } from './calculadora-precio.component.js';

afterEach(() => TestBed.resetTestingModule());

it('calcula utilidad sobre costo y sobre venta con IVA de 16 % y 8 %', () => {
  const calc = TestBed.runInInjectionContext(() => new CalculadoraPrecioComponent());
  calc.costoTexto.set('100');
  calc.margenTexto.set('50');
  calc.iva.set(0.16);
  expect(calc.errorFormula()).toBe('');
  expect(calc.resultado().precioSinIva).toBeCloseTo(150, 2);
  expect(calc.resultado().montoIva).toBeCloseTo(24, 2);
  expect(calc.resultado().precioConIva).toBeCloseTo(174, 2);
  expect(calc.resultado().utilidad).toBeCloseTo(50, 2);

  calc.modo.set('venta');
  calc.margenTexto.set('20');
  calc.iva.set(0.08);
  expect(calc.resultado().precioSinIva).toBeCloseTo(125, 2);
  expect(calc.resultado().precioConIva).toBeCloseTo(135, 2);

  calc.margenTexto.set('100');
  expect(calc.errorFormula()).toContain('menor a 100 %');
});
