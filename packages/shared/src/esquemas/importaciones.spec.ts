import { describe, expect, it } from 'vitest';
import { importacionCargaSchema, importacionValidarEntradaSchema } from './importaciones.js';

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
