import { describe, expect, it } from 'vitest';
import {
  catalogoConsultaSchema,
  categoriaProductoActualizarEntradaSchema,
  categoriaProductoEliminarSchema,
  categoriasListaRespuestaSchema,
  impuestosListaRespuestaSchema,
  unidadesListaRespuestaSchema,
  almacenesListaRespuestaSchema,
} from './catalogos.js';
import {
  almacenCrearSchema,
  almacenActualizarSchema,
  almacenEliminarSchema,
} from './crm-catalogo.js';

const id = '019a6012-8e50-7000-8000-000000000001';
const unidad = { id, clave_sat: 'H87', nombre: 'Pieza', abreviatura: 'pza' };

describe('contratos de almacenes', () => {
  it('acepta alta mínima y cambio de principal con una versión conocida', () => {
    expect(almacenCrearSchema.parse({ nombre: ' Bodega ' })).toEqual({ nombre: 'Bodega' });
    expect(almacenActualizarSchema.parse({ version: 1, es_principal: true })).toEqual({
      version: 1,
      es_principal: true,
    });
    expect(almacenEliminarSchema.parse({ version: 2 })).toEqual({ version: 2 });
    expect(almacenesListaRespuestaSchema.parse({ datos: [], siguiente_cursor: null })).toEqual({
      datos: [],
      siguiente_cursor: null,
    });
  });
  it.each([
    {},
    { nombre: ' ' },
    { nombre: 'Bodega', es_principal: true, activo: false },
    { nombre: 'Bodega', empresa_id: id },
    { nombre: 'Bodega', activo: 'false' },
    { nombre: 'x'.repeat(201) },
  ])('rechaza alta fuera del contrato: %j', (datos) => {
    expect(almacenCrearSchema.safeParse(datos).success).toBe(false);
  });
  it.each([
    { version: 1 },
    { version: 1, nombre: undefined },
    { nombre: 'Sin versión' },
    { version: 0, nombre: 'Cero' },
    { version: '1', nombre: 'Texto' },
    { version: 1, nombre: 'Bodega', creado_por: id },
  ])('rechaza edición fuera del contrato: %j', (datos) => {
    expect(almacenActualizarSchema.safeParse(datos).success).toBe(false);
  });
  it.each([{}, { version: 0 }, { version: '1' }, { version: 1, empresa_id: id }])(
    'rechaza retirada fuera del contrato: %j',
    (datos) => {
      expect(almacenEliminarSchema.safeParse(datos).success).toBe(false);
    },
  );
});
const impuesto = {
  id,
  empresa_id: null,
  clave: 'iva_16',
  nombre: 'IVA 16 %',
  tipo: 'IVA',
  tasa: '0.1600',
  codigo_sat: '002',
};
const padre = '019a6012-8e50-7000-8000-000000000002';
const fecha = '2026-10-18T12:00:00.000Z';
const categoria = {
  id,
  empresa_id: id,
  creado_en: fecha,
  actualizado_en: fecha,
  eliminado_en: null,
  creado_por: id,
  actualizado_por: id,
  version: 1,
  padre_id: null,
  nombre: 'Categoría sintética',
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

describe('contratos de categorías', () => {
  it('actualiza el nombre o la categoría superior sin exigir el otro campo', () => {
    expect(
      categoriaProductoActualizarEntradaSchema.parse({ version: 2, nombre: ' José ' }),
    ).toEqual({ version: 2, nombre: 'José' });
    expect(categoriaProductoActualizarEntradaSchema.parse({ version: 2, padre_id: padre })).toEqual(
      { version: 2, padre_id: padre },
    );
  });

  it('permite volver a raíz mediante una categoría superior nula', () => {
    expect(categoriaProductoActualizarEntradaSchema.parse({ version: 2, padre_id: null })).toEqual({
      version: 2,
      padre_id: null,
    });
  });

  it.each([
    {},
    { version: 1 },
    { nombre: 'Sin versión' },
    { version: '1', nombre: 'Versión como texto' },
    { version: 0, nombre: 'Versión fuera de rango' },
    { version: 1.5, nombre: 'Versión decimal' },
    { version: 1, nombre: '   ' },
    { version: 1, nombre: 20 },
    { version: 1, padre_id: 'otro' },
    { version: 1, padre_id: 20 },
  ])('rechaza cambios incompletos o tipos inválidos: %j', (datos) => {
    expect(categoriaProductoActualizarEntradaSchema.safeParse(datos).success).toBe(false);
  });

  it.each([
    ['empresa_id', id],
    ['id', id],
    ['creado_por', id],
    ['actualizado_por', id],
    ['creado_en', fecha],
    ['actualizado_en', fecha],
    ['eliminado_en', fecha],
  ] as const)('impide escribir el campo de servidor %s', (campo, valor) => {
    expect(
      categoriaProductoActualizarEntradaSchema.safeParse({
        version: 1,
        nombre: 'Nombre válido',
        [campo]: valor,
      }).success,
    ).toBe(false);
    expect(categoriaProductoEliminarSchema.safeParse({ version: 1, [campo]: valor }).success).toBe(
      false,
    );
  });

  it('elimina únicamente con la versión entera conocida', () => {
    expect(categoriaProductoEliminarSchema.parse({ version: 3 })).toEqual({ version: 3 });
    for (const datos of [{}, { version: '3' }, { version: 0 }, { version: 1.5 }, { version: null }])
      expect(categoriaProductoEliminarSchema.safeParse(datos).success).toBe(false);
  });

  it('conserva fechas, autoría y borrado lógico en la respuesta pública', () => {
    const eliminada = {
      ...categoria,
      version: 2,
      padre_id: padre,
      eliminado_en: '2026-10-18T13:00:00.000Z',
      actualizado_en: '2026-10-18T13:00:00.000Z',
      actualizado_por: padre,
    };
    expect(
      categoriasListaRespuestaSchema.parse({
        datos: [categoria, eliminada],
        siguiente_cursor: padre,
      }),
    ).toEqual({ datos: [categoria, eliminada], siguiente_cursor: padre });
    expect(
      categoriasListaRespuestaSchema.parse({
        datos: [{ ...categoria, creado_por: null, actualizado_por: null }],
        siguiente_cursor: null,
      }).datos[0]?.creado_por,
    ).toBeNull();
  });

  it.each([
    { creado_en: 'ayer' },
    { actualizado_en: '2026-10-18' },
    { eliminado_en: false },
    { creado_por: 'otra persona' },
    { actualizado_por: 2 },
    { secreto: 'No exponer' },
  ])('rechaza metadatos inválidos o privados en la respuesta: %j', (cambio) => {
    expect(
      categoriasListaRespuestaSchema.safeParse({
        datos: [{ ...categoria, ...cambio }],
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });

  it('admite una página vacía o cincuenta filas y rechaza exceder ese límite', () => {
    expect(categoriasListaRespuestaSchema.parse({ datos: [], siguiente_cursor: null })).toEqual({
      datos: [],
      siguiente_cursor: null,
    });
    expect(
      categoriasListaRespuestaSchema.parse({
        datos: Array.from({ length: 50 }, () => categoria),
        siguiente_cursor: id,
      }).datos,
    ).toHaveLength(50);
    expect(
      categoriasListaRespuestaSchema.safeParse({
        datos: Array.from({ length: 51 }, () => categoria),
        siguiente_cursor: id,
      }).success,
    ).toBe(false);
  });
});
