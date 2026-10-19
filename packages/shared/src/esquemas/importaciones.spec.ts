import { describe, expect, it } from 'vitest';
import { importacionValidarEntradaSchema } from './importaciones.js';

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
