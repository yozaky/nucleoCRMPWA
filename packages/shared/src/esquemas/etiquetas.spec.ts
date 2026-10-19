import { describe, it, expect } from 'vitest';
import { crearId } from '../formatos.js';
import { etiquetaCrearSchema, etiquetaSchema } from './crm-catalogo.js';
import {
  etiquetasConsultaSchema,
  etiquetaActualizarEntradaSchema,
  etiquetaEliminarEntradaSchema,
  etiquetasListaRespuestaSchema,
  etiquetaSyncCrearSchema,
  etiquetaSyncActualizarSchema,
  etiquetaSyncEliminarSchema,
} from './etiquetas.js';
const id = crearId();
describe('contratos REST de etiquetas', () => {
  it('normaliza el nombre y conserva color opcional o null', () => {
    expect(etiquetaCrearSchema.parse({ nombre: ' Mayorista ', color: '#aAbB09' })).toEqual({
      nombre: 'Mayorista',
      color: '#aAbB09',
    });
    expect(etiquetaCrearSchema.parse({ nombre: 'Mayorista' })).toEqual({ nombre: 'Mayorista' });
  });
  it.each(['red', '#fff', '#GGGGGG', ''])('rechaza color inválido %s', (color) => {
    expect(etiquetaCrearSchema.safeParse({ nombre: 'Sintética', color }).success).toBe(false);
  });
  it.each(['id', 'empresa_id', 'versiones_campos'])('rechaza el campo de servidor %s', (campo) => {
    expect(etiquetaCrearSchema.safeParse({ nombre: 'Sintética', [campo]: id }).success).toBe(false);
  });
  it('exige versión y un campo en PATCH; permite limpiar color y solo recibe versión en DELETE', () => {
    expect(etiquetaActualizarEntradaSchema.parse({ version: 1, color: null })).toEqual({
      version: 1,
      color: null,
    });
    for (const dato of [
      { version: 1 },
      { version: 1, color: undefined },
      { nombre: 'Cambio' },
      { version: 0, nombre: 'Cambio' },
    ])
      expect(etiquetaActualizarEntradaSchema.safeParse(dato).success).toBe(false);
    expect(etiquetaEliminarEntradaSchema.parse({ version: 1 })).toEqual({ version: 1 });
    expect(etiquetaEliminarEntradaSchema.safeParse({ version: 1, nombre: 'Otro' }).success).toBe(
      false,
    );
  });
  it('pagina hasta cincuenta y rechaza filtros que amplían empresa o cliente', () => {
    expect(etiquetasConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(etiquetasConsultaSchema.parse({ limit: '2', cursor: id, q: ' José ' })).toEqual({
      limit: 2,
      cursor: id,
      q: 'José',
    });
    for (const dato of [
      { limit: '51' },
      { cursor: 'otro' },
      { q: ['uno', 'dos'] },
      { cliente_id: id },
      { empresa_id: id },
    ])
      expect(etiquetasConsultaSchema.safeParse(dato).success).toBe(false);
  });
  it('expone solo la etiqueta pública y limita la página de salida', () => {
    const fila = {
      id,
      empresa_id: id,
      creado_por: null,
      actualizado_por: null,
      creado_en: '2026-10-18T12:00:00Z',
      actualizado_en: '2026-10-18T12:00:00Z',
      eliminado_en: null,
      version: 1,
      nombre: 'Sintética',
      color: null,
    };
    expect(() => etiquetaSchema.toJSONSchema({ io: 'output' })).not.toThrow();
    expect(
      etiquetasListaRespuestaSchema.parse({ datos: [fila], siguiente_cursor: null }).datos,
    ).toEqual([fila]);
    expect(etiquetaSchema.safeParse({ ...fila, versiones_campos: {} }).success).toBe(false);
    expect(
      etiquetasListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => fila),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });
});

describe('contratos de push de etiquetas', () => {
  it('normaliza el nombre, admite color null y exige un cambio en la edición', () => {
    expect(etiquetaSyncCrearSchema.parse({ nombre: ' Mayorista ', color: '#aAbB09' })).toEqual({
      nombre: 'Mayorista',
      color: '#aAbB09',
    });
    expect(etiquetaSyncActualizarSchema.parse({ color: null })).toEqual({ color: null });
    expect(etiquetaSyncActualizarSchema.parse({ nombre: ' Cambio ' })).toEqual({
      nombre: 'Cambio',
    });
    expect(etiquetaSyncActualizarSchema.safeParse({}).success).toBe(false);
    expect(etiquetaSyncActualizarSchema.safeParse({ color: undefined }).success).toBe(false);
    expect(etiquetaSyncEliminarSchema.parse({})).toEqual({});
  });
  it.each([
    'id',
    'empresa_id',
    'cliente_id',
    'creado_por',
    'actualizado_por',
    'version',
    'versiones_campos',
    'eliminado_en',
  ])('no admite %s en el alta ni en la edición', (campo) => {
    expect(etiquetaSyncCrearSchema.safeParse({ nombre: 'Sintética', [campo]: id }).success).toBe(
      false,
    );
    expect(etiquetaSyncActualizarSchema.safeParse({ nombre: 'Cambio', [campo]: id }).success).toBe(
      false,
    );
    expect(etiquetaSyncEliminarSchema.safeParse({ [campo]: id }).success).toBe(false);
  });
  it.each(['red', '#fff', '#GGGGGG', ''])('rechaza color no canónico %s', (color) => {
    expect(etiquetaSyncCrearSchema.safeParse({ nombre: 'Sintética', color }).success).toBe(false);
    expect(etiquetaSyncActualizarSchema.safeParse({ color }).success).toBe(false);
  });
});
