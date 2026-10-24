import { expect, it } from 'vitest';
import {
  calcularAplicacionPago,
  calcularSaldoNota,
  calcularSaldoCliente,
  sugerirAplicacionesPago,
} from './pagos.js';
const ids = [
  '019a0000-0000-7000-8000-000000000001',
  '019a0000-0000-7000-8000-000000000002',
  '019a0000-0000-7000-8000-000000000003',
] as const;
const notas = ids.map((id, i) => ({
  id,
  saldo: ['10.01', '20.02', '30.03'][i]!,
  fecha_emision: `2026-10-${21 + i}`,
}));
it('aplica un abono parcial y conserva exactamente los centavos restantes', () => {
  expect(
    calcularAplicacionPago('5.01', [{ nota_venta_id: ids[0], monto_aplicado: '5.01' }], notas),
  ).toEqual({ monto_aplicado: '5.01', sin_aplicar: '0.00' });
  expect(
    calcularSaldoNota({
      total: '10.01',
      aplicaciones: ['5.01'],
      fecha_vencimiento: '2026-10-24',
      hoy: '2026-10-24',
    }),
  ).toEqual({ total_pagado: '5.01', saldo: '5.00', estatus_cobro: 'parcial' });
});
it('un pago cubre tres notas y conserva el excedente como saldo a favor', () => {
  const aplicaciones = notas.map((n) => ({ nota_venta_id: n.id, monto_aplicado: n.saldo }));
  expect(calcularAplicacionPago('100.00', aplicaciones, notas)).toEqual({
    monto_aplicado: '60.06',
    sin_aplicar: '39.94',
  });
  expect(calcularSaldoCliente(['0.00', '0.00', '0.00'], ['39.94'])).toBe('-39.94');
  expect(calcularAplicacionPago('0.01', [], [])).toEqual({
    monto_aplicado: '0.00',
    sin_aplicar: '0.01',
  });
});
it('cien abonos de un centavo liquidan exactamente un peso', () => {
  expect(
    calcularSaldoNota({
      total: '1.00',
      aplicaciones: Array.from({ length: 100 }, () => '0.01'),
      fecha_vencimiento: '2026-10-01',
      hoy: '2026-10-24',
    }),
  ).toEqual({ total_pagado: '1.00', saldo: '0.00', estatus_cobro: 'pagada' });
});
it.each([
  { aplicaciones: [], hoy: '2026-10-24', estado: 'pendiente' },
  { aplicaciones: ['1.00'], hoy: '2026-10-24', estado: 'parcial' },
  { aplicaciones: [], hoy: '2026-10-25', estado: 'vencida' },
  { aplicaciones: ['1.00'], hoy: '2026-10-25', estado: 'vencida' },
])(
  'deriva estado $estado con vencimiento de calendario y saldo positivo',
  ({ aplicaciones, hoy, estado }) => {
    expect(
      calcularSaldoNota({ total: '10.01', aplicaciones, fecha_vencimiento: '2026-10-24', hoy })
        .estatus_cobro,
    ).toBe(estado);
  },
);
it('excluir un pago cancelado restaura su saldo sin alterar otros abonos', () => {
  const base = { total: '10.01', fecha_vencimiento: '2026-10-24', hoy: '2026-10-24' };
  expect(calcularSaldoNota({ ...base, aplicaciones: ['4.00', '6.01'] }).saldo).toBe('0.00');
  expect(calcularSaldoNota({ ...base, aplicaciones: ['4.00'] }).saldo).toBe('6.01');
  expect(calcularSaldoCliente(['6.01', '1.99'], ['0.01'])).toBe('7.99');
});
it('una nota de total cero permanece pagada y cero no conserva signo negativo', () => {
  expect(
    calcularSaldoNota({
      total: '0.00',
      aplicaciones: [],
      fecha_vencimiento: '2026-10-01',
      hoy: '2026-10-24',
    }).estatus_cobro,
  ).toBe('pagada');
  expect(calcularSaldoCliente(['1.00'], ['1.00'])).toBe('0.00');
});
it('sugiere por antigüedad y desempata por id sin modificar entradas', () => {
  const entrada = Object.freeze([
    Object.freeze(notas[2]!),
    Object.freeze(notas[1]!),
    Object.freeze(notas[0]!),
  ]);
  expect(sugerirAplicacionesPago('15.02', entrada)).toEqual([
    { nota_venta_id: ids[0], monto_aplicado: '10.01' },
    { nota_venta_id: ids[1], monto_aplicado: '5.01' },
  ]);
  expect(entrada[0]!.id).toBe(ids[2]);
  expect(
    sugerirAplicacionesPago(
      '0.01',
      notas.map((n) => ({ ...n, fecha_emision: '2026-10-24' })).reverse(),
    ),
  ).toEqual([{ nota_venta_id: ids[0], monto_aplicado: '0.01' }]);
  expect(sugerirAplicacionesPago('1.00', [{ ...notas[0]!, saldo: '0.00' }])).toEqual([]);
});
it.each(['-1', '1e2', '01.00', '1.001', '1000000000000.00', 'NaN', 'Infinity'])(
  'rechaza el importe inválido %s sin redondearlo',
  (monto) => {
    expect(() => calcularAplicacionPago(monto, [], [])).toThrow();
  },
);
it('rechaza pagos y aplicaciones de cero, duplicados, referencias ausentes y exceso de abono', () => {
  const a = { nota_venta_id: ids[0], monto_aplicado: '1.00' };
  expect(() => calcularAplicacionPago('0.00', [], [])).toThrow();
  expect(() => calcularAplicacionPago('2.00', [a, a], notas)).toThrow('No repitas');
  expect(() => calcularAplicacionPago('1.00', [a], [])).toThrow('no está disponible');
  expect(() => calcularAplicacionPago('11.00', [{ ...a, monto_aplicado: '10.02' }], notas)).toThrow(
    'saldo disponible',
  );
  expect(() => calcularAplicacionPago('0.99', [a], notas)).toThrow('monto del pago');
  expect(() => calcularAplicacionPago('1.00', [{ ...a, monto_aplicado: '0' }], notas)).toThrow();
  expect(() => sugerirAplicacionesPago('1.00', [notas[0]!, notas[0]!])).toThrow('No repitas');
});
it('rechaza sobrepago en la nota y desbordamiento del saldo de cliente', () => {
  expect(() =>
    calcularSaldoNota({
      total: '0.01',
      aplicaciones: ['0.02'],
      fecha_vencimiento: '2026-10-24',
      hoy: '2026-10-24',
    }),
  ).toThrow('total');
  expect(() => calcularSaldoCliente(['999999999999.99', '0.01'], [])).toThrow('NUMERIC');
  expect(() => calcularSaldoCliente([], ['999999999999.99', '0.01'])).toThrow('NUMERIC');
  expect(calcularSaldoCliente(['999999999999.99', '0.01'], ['0.01'])).toBe('999999999999.99');
});
it.each(['2026-02-30', '0000-01-01'])(
  'rechaza fechas inválidas para el estado o la sugerencia: %s',
  (fecha) => {
    expect(() =>
      calcularSaldoNota({
        total: '1.00',
        aplicaciones: [],
        fecha_vencimiento: fecha,
        hoy: '2026-10-24',
      }),
    ).toThrow();
    expect(() =>
      sugerirAplicacionesPago('1.00', [{ ...notas[0]!, fecha_emision: fecha }]),
    ).toThrow();
  },
);
