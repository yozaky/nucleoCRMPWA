import { expect, it } from 'vitest';
import { cantidadPendientePedido } from './surtido.js';
import {
  pedidoCrearEntradaSchema,
  pedidoActualizarEntradaSchema,
  pedidosConsultaSchema,
} from './esquemas/pedidos.js';
it.each([
  ['1.500', '0.125', '1.375'],
  ['99999999999.999', '0.001', '99999999999.998'],
  ['0.001', '0.001', '0.000'],
  ['0', '0', '0.000'],
])('calcula pendiente exacto de %s menos %s', (a, b, total) =>
  expect(cantidadPendientePedido(a, b)).toBe(total),
);
it.each([
  ['1', '1.001'],
  ['NaN', '0'],
  ['1', '-1'],
  ['1.0001', '0'],
  ['100000000000', '0'],
])('rechaza cantidad inválida %s menos %s', (a, b) =>
  expect(() => cantidadPendientePedido(a, b)).toThrow(),
);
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
  fecha_pedido: '2026-10-21',
  partidas: [partida],
};
it('rechaza campos internos, fechas invertidas y orden repetido en pedidos REST', () => {
  expect(pedidoCrearEntradaSchema.safeParse(entrada).success).toBe(true);
  for (const campos of [
    { empresa_id: entrada.cliente_id },
    { total: '0.06' },
    { estado: 'confirmado' },
    { id: entrada.cliente_id },
    { entrega_estimada: '2026-10-20' },
    { fecha_pedido: '0000-01-01' },
    { partidas: [partida, partida] },
    { partidas: [{ ...partida, exento: true }] },
  ])
    expect(pedidoCrearEntradaSchema.safeParse({ ...entrada, ...campos }).success).toBe(false);
});
it('PATCH exige un cambio y la versión, y la consulta solo recibe límite textual válido', () => {
  expect(pedidoActualizarEntradaSchema.safeParse({ version: 1 }).success).toBe(false);
  expect(
    pedidoActualizarEntradaSchema.safeParse({ version: 1, notas: 'Entrega acordada' }).success,
  ).toBe(true);
  expect(pedidosConsultaSchema.parse({ limit: '50' }).limit).toBe(50);
  expect(pedidosConsultaSchema.safeParse({ limit: 50 }).success).toBe(false);
  expect(pedidosConsultaSchema.safeParse({ limit: '51' }).success).toBe(false);
});
