import { describe, expect, it } from 'vitest';
import {
  catalogoConsultaSchema,
  impuestosListaRespuestaSchema,
  unidadesListaRespuestaSchema,
} from './catalogos.js';

const id = '019a6012-8e50-7000-8000-000000000001';
const unidad = { id, clave_sat: 'H87', nombre: 'Pieza', abreviatura: 'pza' };
const impuesto = {
  id,
  empresa_id: null,
  clave: 'iva_16',
  nombre: 'IVA 16 %',
  tipo: 'IVA',
  tasa: '0.1600',
  codigo_sat: '002',
};

describe('contratos de consulta de catálogos', () => {
  it('usa páginas de cincuenta y limpia espacios en la búsqueda', () => {
    expect(catalogoConsultaSchema.parse({ q: ' José ' })).toEqual({ limit: 50, q: 'José' });
    expect(catalogoConsultaSchema.parse({ limit: '2', cursor: id })).toEqual({
      limit: 2,
      cursor: id,
    });
  });

  it.each([
    { limit: '0' },
    { limit: '51' },
    { limit: '1.5' },
    { limit: 5 },
    { cursor: 'otro' },
    { empresa_id: id },
    { q: ['nombre'] },
  ])('rechaza consulta inválida o ámbito enviado: %j', (datos) => {
    expect(catalogoConsultaSchema.safeParse(datos).success).toBe(false);
  });

  it('impide campos del servidor y páginas fuera del contrato', () => {
    expect(
      unidadesListaRespuestaSchema.safeParse({
        datos: [{ ...unidad, secreto: 'no exponer' }],
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
    expect(
      unidadesListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => unidad),
        siguiente_cursor: id,
      }).success,
    ).toBe(false);
  });

  it('conserva tasas como texto y exento sin tasa', () => {
    expect(
      impuestosListaRespuestaSchema.parse({
        datos: [impuesto, { ...impuesto, clave: 'exento', tasa: null }],
        siguiente_cursor: null,
      }).datos[0]?.tasa,
    ).toBe('0.1600');
    expect(
      impuestosListaRespuestaSchema.safeParse({
        datos: [{ ...impuesto, tasa: 0.16 }],
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});
