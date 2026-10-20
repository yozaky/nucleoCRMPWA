import { describe, expect, it } from 'vitest';
import {
  importacionCargaSchema,
  importacionValidarEntradaSchema,
  importacionReporteConsultaSchema,
  importacionVistaPreviaSchema,
  importacionAplicarSchema,
  importacionPlantillaParametrosSchema,
  importacionColumnasRespuestaSchema,
} from './importaciones.js';
import { crearId } from '../formatos.js';
describe('inspección efímera de columnas', () => {
  const entrada = { formato: 'csv', columnas: ['Nombre', 'Correo'], total_filas: 200 };
  it('solo permite metadatos estructurales, sin filas originales', () => {
    expect(importacionColumnasRespuestaSchema.parse(entrada)).toEqual(entrada);
    expect(
      importacionColumnasRespuestaSchema.safeParse({ ...entrada, filas: [{ nombre: 'Sintético' }] })
        .success,
    ).toBe(false);
  });
  it('limita columnas, cabeceras y conteo', () => {
    for (const cambio of [
      { columnas: [] },
      { columnas: Array(51).fill('Columna') },
      { columnas: ['x'.repeat(201)] },
      { total_filas: 10001 },
      { total_filas: -1 },
    ])
      expect(importacionColumnasRespuestaSchema.safeParse({ ...entrada, ...cambio }).success).toBe(
        false,
      );
  });
});

describe('selección de plantillas', () => {
  it.each(['clientes', 'productos'])('acepta el tipo %s', (tipo) => {
    expect(importacionPlantillaParametrosSchema.parse({ tipo })).toEqual({ tipo });
  });
  it.each([{}, { tipo: 'ventas' }, { tipo: 'clientes', empresa_id: crearId() }])(
    'rechaza tipos o identidad extra: %j',
    (entrada) => {
      expect(importacionPlantillaParametrosSchema.safeParse(entrada).success).toBe(false);
    },
  );
});

describe('aplicación explícita de importaciones', () => {
  it('exige la versión JSON del reporte conocido', () => {
    expect(importacionAplicarSchema.parse({ version: 2 })).toEqual({ version: 2 });
  });
  it.each([
    {},
    { version: 0 },
    { version: -1 },
    { version: '2' },
    { version: 1.5 },
    { version: 2, empresa_id: crearId() },
  ])('rechaza versiones o identidades no válidas: %j', (entrada) => {
    expect(importacionAplicarSchema.safeParse(entrada).success).toBe(false);
  });
});

describe('mapeo explícito de importaciones', () => {
  it.each(['clientes', 'productos'] as const)('acepta campos permitidos de %s', (tipo) => {
    expect(
      importacionValidarEntradaSchema.safeParse({
        tipo,
        mapeo_columnas: {
          Nombre: 'nombre',
          ...(tipo === 'productos' ? { Precio: 'precio_venta' } : { Correo: 'correo' }),
        },
      }).success,
    ).toBe(true);
  });
  it.each(['empresa_id', 'origen', 'saldo_cache', 'version', 'creado_por', 'eliminado_en'])(
    'rechaza %s como destino',
    (campo) => {
      expect(
        importacionValidarEntradaSchema.safeParse({
          tipo: 'clientes',
          mapeo_columnas: { Nombre: 'nombre', Extra: campo },
        }).success,
      ).toBe(false);
    },
  );
  const invalidos: readonly unknown[] = [
    { tipo: 'clientes', mapeo_columnas: { Correo: 'correo' } },
    { tipo: 'productos', mapeo_columnas: { Nombre: 'nombre' } },
    { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre', Otro: 'nombre' } },
    { tipo: 'clientes', mapeo_columnas: { ' Nombre ': 'nombre' } },
    { tipo: 'clientes', mapeo_columnas: { constructor: 'nombre' } },
    { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre' }, empresa_id: 'no-permitida' },
    { tipo: 'ventas', mapeo_columnas: { Nombre: 'nombre' } },
  ];
  for (const [posicion, entrada] of invalidos.entries()) {
    it(`rechaza mapeo incompleto, ambiguo o ajeno al contrato: caso ${posicion + 1}`, () => {
      expect(importacionValidarEntradaSchema.safeParse(entrada).success).toBe(false);
    });
  }
});

describe('carga multipart de importaciones', () => {
  it('convierte únicamente el mapeo de texto a un contrato estricto', () => {
    const datos = { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre', Correo: 'correo' } };
    expect(
      importacionCargaSchema.parse({
        ...datos,
        mapeo_columnas: JSON.stringify(datos.mapeo_columnas),
      }),
    ).toEqual(datos);
  });
  it.each([
    '{',
    'null',
    '[]',
    'true',
    '"nombre"',
    '{"Nombre":3}',
    '{"Nombre":{"campo":"nombre"}}',
    '{"Nombre":"empresa_id"}',
    '{"Nombre":"nombre","Otro":"nombre"}',
  ])('rechaza JSON o mapeo inválido: %s', (mapeo_columnas) => {
    expect(importacionCargaSchema.safeParse({ tipo: 'clientes', mapeo_columnas }).success).toBe(
      false,
    );
  });
  const invalidos = [
    { tipo: 'clientes', mapeo_columnas: { Nombre: 'nombre' } },
    { tipo: ['clientes', 'productos'], mapeo_columnas: '{"Nombre":"nombre"}' },
    { tipo: 'clientes', mapeo_columnas: ['{"Nombre":"nombre"}'] },
    { tipo: 'clientes', mapeo_columnas: '{"Nombre":"nombre"}', empresa_id: 'no-permitida' },
    { tipo: 'clientes', mapeo_columnas: ' '.repeat(32_769) },
  ];
  for (const [posicion, entrada] of invalidos.entries())
    it(`rechaza campos repetidos, desconocidos o fuera de tamaño: caso ${posicion + 1}`, () => {
      expect(importacionCargaSchema.safeParse(entrada).success).toBe(false);
    });
});

describe('reporte y vista previa acotados', () => {
  it('pagina por cursor y limita a cincuenta errores', () => {
    expect(importacionReporteConsultaSchema.parse({})).toEqual({ limit: 50 });
    expect(importacionReporteConsultaSchema.parse({ limit: '2', cursor: crearId() }).limit).toBe(2);
  });
  it.each([
    { limit: '0' },
    { limit: '51' },
    { cursor: 'invalido' },
    { empresa_id: crearId() },
    { q: 'dato-privado' },
  ])('rechaza filtros o cursores ajenos: %j', (datos) => {
    expect(importacionReporteConsultaSchema.safeParse(datos).success).toBe(false);
  });
  it('admite muestra sin valores crudos para filas inválidas', () => {
    expect(
      importacionVistaPreviaSchema.safeParse({
        importacion_id: crearId(),
        muestra: [{ fila: 2, valores: null, tiene_errores: true, campos_recortados: [] }],
        muestra_recortada: false,
      }).success,
    ).toBe(true);
  });
  it.each([0, 1, 22])('rechaza muestras fuera de límites: %i', (caso) => {
    const muestra =
      caso === 22
        ? Array.from({ length: 21 }, () => ({
            fila: 2,
            valores: { nombre: 'Cliente sintético' },
            tiene_errores: false,
            campos_recortados: [],
          }))
        : [{ fila: caso, valores: null, tiene_errores: true, campos_recortados: [] }];
    expect(
      importacionVistaPreviaSchema.safeParse({
        importacion_id: crearId(),
        muestra,
        muestra_recortada: false,
      }).success,
    ).toBe(false);
  });
  it('rechaza valores sin recortar y rutas privadas en la respuesta', () => {
    const base = {
      importacion_id: crearId(),
      muestra: [
        {
          fila: 2,
          valores: { nombre: 'a'.repeat(201) },
          tiene_errores: false,
          campos_recortados: [],
        },
      ],
      muestra_recortada: true,
    };
    expect(importacionVistaPreviaSchema.safeParse(base).success).toBe(false);
    expect(
      importacionVistaPreviaSchema.safeParse({ ...base, muestra: [], ruta_storage: 'privada' })
        .success,
    ).toBe(false);
  });
});
