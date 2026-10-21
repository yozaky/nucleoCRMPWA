import { describe, expect, it } from 'vitest';
import { vencimientoNota } from './vencimiento-nota.js';
import {
  claveEmisionSchema,
  notaVentaCrearEntradaSchema,
  origenNotaEntradaSchema,
} from './esquemas/notas-venta.js';
describe('vencimiento de una nota de venta', () => {
  it.each([
    ['2026-10-21', 'contado', 30, '2026-10-21'],
    ['2026-10-21', 'credito', 0, '2026-10-21'],
    ['2026-10-21', 'credito', 15, '2026-11-05'],
    ['2028-02-28', 'credito', 1, '2028-02-29'],
    ['2027-02-28', 'credito', 1, '2027-03-01'],
    ['2026-12-25', 'credito', 15, '2027-01-09'],
  ] as const)('%s %s %s días', (fecha, condicion, dias, esperado) =>
    expect(vencimientoNota(fecha, condicion, dias)).toBe(esperado),
  );
  it.each(['2026-02-30', '0000-01-01', 'fecha', '2026-13-01'])('rechaza fecha %s', (fecha) =>
    expect(() => vencimientoNota(fecha, 'credito', 1)).toThrow(),
  );
  it.each([-1, 1.5, Number.NaN, 2_147_483_648])('rechaza días %s', (dias) =>
    expect(() => vencimientoNota('2026-01-01', 'credito', dias)).toThrow(),
  );
  it('rechaza desbordar el rango de fechas', () =>
    expect(() => vencimientoNota('9999-12-31', 'credito', 1)).toThrow());
});
describe('contratos estrictos de nota', () => {
  const partida = {
    orden: 0,
    descripcion: 'Servicio sintético',
    unidad: 'Servicio',
    cantidad: '1.500',
    precio_unitario: '0.03',
    precio_incluye_iva: false,
    descuento_pct: '0',
    tasa_impuesto: '0.16',
  };
  const entrada = {
    cliente_id: '019a0000-0000-7000-8000-000000000001',
    fecha_emision: '2026-10-21',
    condicion_pago: 'contado',
    partidas: [partida],
  };
  it('admite centavos y cantidades decimales como texto', () =>
    expect(notaVentaCrearEntradaSchema.safeParse(entrada).success).toBe(true));
  it.each([
    { ...entrada, total: '0.06' },
    { ...entrada, condicion_pago: 'otra' },
    { ...entrada, fecha_emision: '0000-01-01' },
    { ...entrada, partidas: [partida, partida] },
    { ...entrada, partidas: [{ ...partida, exento: true }] },
    { ...entrada, partidas: [{ ...partida, cantidad: 1.5 }] },
  ])('rechaza valores manipulados o ambiguos', (e) =>
    expect(notaVentaCrearEntradaSchema.safeParse(e).success).toBe(false),
  );
  it.each(['', ' clave', 'clave con espacios', 'x'.repeat(129), 'ñ'])('rechaza clave %s', (clave) =>
    expect(claveEmisionSchema.safeParse(clave).success).toBe(false),
  );
  it('admite clave estable y origen con condición explícita', () => {
    expect(claveEmisionSchema.parse('nv:019a0000-0000-7000-8000-000000000001')).toContain('nv:');
    expect(origenNotaEntradaSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(
      origenNotaEntradaSchema.safeParse({
        version: 1,
        condicion_pago: 'credito',
        empresa_id: entrada.cliente_id,
      }).success,
    ).toBe(false);
  });
});
