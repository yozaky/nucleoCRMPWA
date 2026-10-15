import { describe, expect, it } from 'vitest';
import { validate, version } from 'uuid';
import { cabeEnLimite } from './constantes.js';
import {
  crearId,
  enlaceWhatsApp,
  esRfcValido,
  formatearFolio,
  formatearImporte,
  normalizarRfc,
  normalizarTelefono,
} from './formatos.js';

describe('identificadores, contacto y formatos', () => {
  it('genera UUID v7 distintos', () => {
    const ids = new Set(Array.from({ length: 100 }, crearId));
    expect(ids.size).toBe(100);
    for (const id of ids) {
      expect(validate(id)).toBe(true);
      expect(version(id)).toBe(7);
    }
  });
  it('normaliza captura mexicana y codifica el mensaje de WhatsApp', () => {
    expect(normalizarTelefono('(55) 1234-5678')).toBe('+525512345678');
    expect(normalizarTelefono('+52 55 1234 5678')).toBe('+525512345678');
    const url = new URL(enlaceWhatsApp('5512345678', 'Cotización & saldo $20.00'));
    expect(url.hostname).toBe('wa.me');
    expect(url.pathname).toBe('/525512345678');
    expect(url.searchParams.get('text')).toBe('Cotización & saldo $20.00');
    for (const valor of [
      '123',
      'Teléfono 5512345678',
      '5512345678 ext 123',
      'javascript:alert(1)',
    ]) {
      expect(() => normalizarTelefono(valor)).toThrow();
    }
  });
  it('valida longitud y fecha del RFC sin afirmar inscripción fiscal', () => {
    expect(normalizarRfc(' xaxx010101000 ')).toBe('XAXX010101000');
    expect(esRfcValido('XEXX010101000')).toBe(true);
    expect(esRfcValido('ABC000229AB1')).toBe(true);
    for (const valor of [
      'ABC010229AB1',
      'ABC001332AB1',
      'ABC000000AB1',
      'ABC010101AB',
      '123010101AB1',
    ]) {
      expect(esRfcValido(valor)).toBe(false);
    }
  });
  it('formatea folios con precisión superior a Number.MAX_SAFE_INTEGER', () => {
    expect(formatearFolio('cotizacion', 42)).toBe('COT-000042');
    expect(formatearFolio('nota_venta', '9007199254740993')).toBe('NV-9007199254740993');
    expect(() => formatearFolio('pedido', 0)).toThrow();
    expect(() => formatearFolio('pedido', 1.5)).toThrow();
    expect(() => formatearFolio('pedido', Number.MAX_SAFE_INTEGER + 1)).toThrow();
  });
  it('conserva centavos y signo al formatear importes', () => {
    expect(formatearImporte('1234.50')).toBe('$1,234.50');
    expect(formatearImporte('-0.01')).toBe('-$0.01');
    expect(formatearImporte('999999999999.99')).toBe('$999,999,999,999.99');
    expect(() => formatearImporte('1e5')).toThrow();
    expect(() => formatearImporte(1234.5 as unknown as string)).toThrow();
    expect(() => formatearImporte('1.234')).toThrow();
  });
  it('evalúa límites de suscripción sin codificar límites de planes', () => {
    expect(cabeEnLimite(29, 30)).toBe(true);
    expect(cabeEnLimite(30, 30)).toBe(false);
    expect(cabeEnLimite(100, null)).toBe(true);
    expect(cabeEnLimite(100, 30)).toBe(false);
    expect(() => cabeEnLimite(-1, 30)).toThrow();
  });
});
