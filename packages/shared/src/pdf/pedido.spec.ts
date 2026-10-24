import { expect, it } from 'vitest';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { pedidoPdfEntradaSchema, plantillaPedidoPdf } from './pedido.js';
function entrada() {
  const { descuento_monto, ...p } = calcularPartida({
    cantidad: '1.500',
    precio_unitario: '0.03',
    precio_incluye_iva: false,
    descuento_pct: '0',
    tasa_impuesto: '0.16',
  });
  void descuento_monto;
  const partidas = [{ ...p, descripcion: 'Producto sintético', unidad: 'Pieza' }];
  return {
    empresa: { nombre: 'Empresa sintética' },
    cliente: { nombre: 'Cliente sintético' },
    pedido: {
      folio: 'PED-000042',
      estado: 'confirmado' as const,
      fecha_pedido: '2026-10-21',
      entrega_estimada: '2026-10-24',
      moneda: 'MXN' as const,
      ...calcularTotales(partidas),
    },
    partidas,
  };
}
it('muestra folio, estado, entrega y centavos sin texto de cotización', () => {
  const d = plantillaPedidoPdf(entrada()),
    s = JSON.stringify(d.content);
  expect(s).toContain('PED-000042');
  expect(s).toContain('Confirmado');
  expect(s).toContain('24 oct 2026');
  expect(s).toContain('$0.06');
  expect(s).not.toContain('Vigencia');
  expect(d.info?.title).toBe('Pedido PED-000042');
});
it('rechaza notas, costos y cantidades o importes manipulados', () => {
  const e = entrada();
  expect(
    pedidoPdfEntradaSchema.safeParse({ ...e, pedido: { ...e.pedido, notas: 'Privado' } }).success,
  ).toBe(false);
  expect(
    pedidoPdfEntradaSchema.safeParse({
      ...e,
      partidas: [{ ...e.partidas[0], costo_unitario: '1.00' }],
    }).success,
  ).toBe(false);
  expect(
    pedidoPdfEntradaSchema.safeParse({ ...e, pedido: { ...e.pedido, total: '0.05' } }).success,
  ).toBe(false);
});
it('identifica la copia local conservando folio, estado, importes y cancelación', () => {
  for (const estado of ['borrador', 'confirmado', 'parcial', 'surtido', 'cancelado'] as const) {
    const e = entrada();
    const s = JSON.stringify(
      plantillaPedidoPdf({ ...e, pedido: { ...e.pedido, estado } }, true).content,
    );
    expect(s).toContain('Copia guardada en este dispositivo');
    expect(s).toContain('PED-000042');
    expect(s).toContain('$0.06');
    if (estado === 'cancelado') expect(s).toContain('No surtir');
  }
});
it.each(['borrador', 'cancelado'] as const)(
  'distingue pedido %s sin autorizar surtido',
  (estado) => {
    const e = entrada(),
      s = JSON.stringify(plantillaPedidoPdf({ ...e, pedido: { ...e.pedido, estado } }).content);
    expect(s).toContain(estado === 'cancelado' ? 'No surtir' : 'Borrador.');
  },
);
