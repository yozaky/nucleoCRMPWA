import { describe, expect, it } from 'vitest';
import { movimientoInventarioRegistrarSchema as schema } from './crm-catalogo.js';

const entrada = {
  almacen_id: '019a6012-8e50-7000-8000-000000000001',
  producto_id: '019a6012-8e50-7000-8000-000000000002',
  tipo: 'entrada',
  cantidad: '0.125',
  clave_idempotencia: 'entrada-sintetica',
  ocurrio_en: '2026-10-18T10:00:00-06:00',
};

describe('contrato interno de inventario', () => {
  it('acepta milésimas como texto y completa referencias opcionales', () => {
    expect(schema.parse(entrada)).toEqual({
      ...entrada,
      costo_unitario: null,
      motivo: null,
      ref_tipo: null,
      ref_id: null,
      ref_partida_id: null,
      revierte_a: null,
    });
  });

  it.each([
    ['entrada', '0.001'],
    ['devolucion', '1'],
    ['inventario_inicial', '1'],
    ['salida', '-0.001'],
    ['merma', '-1'],
    ['ajuste', '-1'],
    ['ajuste', '1'],
  ])('acepta el signo de %s: %s', (tipo, cantidad) => {
    expect(schema.safeParse({ ...entrada, tipo, cantidad }).success).toBe(true);
  });

  it.each([
    ['entrada', '-1'],
    ['devolucion', '-1'],
    ['inventario_inicial', '-1'],
    ['salida', '1'],
    ['merma', '1'],
    ['ajuste', '0'],
    ['ajuste', '-0.000'],
  ])('rechaza el signo de %s: %s', (tipo, cantidad) => {
    expect(schema.safeParse({ ...entrada, tipo, cantidad }).success).toBe(false);
  });

  it.each(['NaN', 'Infinity', 'no es decimal', '1e3', '1.0001', '100000000000', 0.1, null])(
    'rechaza cantidades inválidas sin lanzar durante la validación: %s',
    (cantidad) => {
      expect(schema.safeParse({ ...entrada, cantidad }).success).toBe(false);
    },
  );

  it.each(['empresa_id', 'id', 'creado_por', 'version', 'eliminado_en'])(
    'rechaza el campo del servidor %s',
    (campo) => {
      expect(schema.safeParse({ ...entrada, [campo]: entrada.producto_id }).success).toBe(false);
    },
  );

  it('rechaza claves vacías y costos negativos', () => {
    expect(schema.safeParse({ ...entrada, clave_idempotencia: ' ' }).success).toBe(false);
    expect(schema.safeParse({ ...entrada, costo_unitario: '-0.01' }).success).toBe(false);
  });
});
