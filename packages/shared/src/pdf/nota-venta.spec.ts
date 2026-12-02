import { expect, it } from 'vitest';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { notaVentaPdfEntradaSchema, plantillaNotaVentaPdf } from './nota-venta.js';
function entrada() {
  const { descuento_monto, ...p } = calcularPartida({
    cantidad: '1.500',
    precio_unitario: '0.03',
    precio_incluye_iva: false,
    descuento_pct: '0',
    tasa_impuesto: '0.16',
  });
  void descuento_monto;
  const partidas = [{ ...p, descripcion: 'Servicio sintético', unidad: 'Servicio' }];
  return {
    empresa: { nombre: 'Empresa sintética' },
    cliente: { nombre: 'Cliente sintético' },
    nota_venta: {
      folio: 'NV-000042',
      estado: 'emitida' as const,
      condicion_pago: 'credito' as const,
      fecha_emision: '2026-10-21',
      fecha_vencimiento: '2026-11-05',
      total_pagado: '0.02',
      saldo: '0.04',
      estatus_cobro: 'parcial' as const,
      ...calcularTotales(partidas),
    },
    partidas,
  };
}
it('conserva total, abono, saldo, crédito y vencimiento sin costos', () => {
  const e = entrada(),
    s = JSON.stringify(plantillaNotaVentaPdf(e).content);
  for (const t of ['$0.06', '$0.02', '$0.04', 'crédito', '5 nov 2026', 'Parcial'])
    expect(s).toContain(t);
  expect(
    notaVentaPdfEntradaSchema.safeParse({
      ...e,
      partidas: [{ ...e.partidas[0], costo_unitario: '1.00' }],
    }).success,
  ).toBe(false);
});
it('presenta todos los importes de una nota en su propia moneda', () => {
  const e = entrada();
  const contenido = JSON.stringify(
    plantillaNotaVentaPdf({ ...e, nota_venta: { ...e.nota_venta, moneda: 'USD' } }).content,
  );
  for (const valor of ['0.06', '0.02', '0.04']) expect(contenido).toContain('USD\u00a0' + valor);
});
it.each([{ saldo: '0.05' }, { estatus_cobro: 'pagada' }, { fecha_vencimiento: null }])(
  'rechaza cobro o vencimiento incoherente %j',
  (cambio) => {
    const e = entrada();
    expect(
      notaVentaPdfEntradaSchema.safeParse({ ...e, nota_venta: { ...e.nota_venta, ...cambio } })
        .success,
    ).toBe(false);
  },
);
it.each(['borrador', 'cancelada'] as const)('explica que %s no genera saldo exigible', (estado) => {
  const e = entrada(),
    n = { ...e.nota_venta, estado, total_pagado: '0.00', saldo: '0.00' };
  expect(JSON.stringify(plantillaNotaVentaPdf({ ...e, nota_venta: n }).content)).toContain(
    estado === 'borrador' ? 'No acredita' : 'Sin saldo exigible',
  );
  expect(
    notaVentaPdfEntradaSchema.safeParse({ ...e, nota_venta: { ...n, saldo: '0.01' } }).success,
  ).toBe(false);
});
it.each(['borrador', 'emitida', 'cancelada'] as const)(
  'identifica la copia local y conserva el estado %s',
  (estado) => {
    const e = entrada();
    const n =
      estado === 'emitida'
        ? e.nota_venta
        : { ...e.nota_venta, estado, total_pagado: '0.00', saldo: '0.00' };
    const contenido = JSON.stringify(plantillaNotaVentaPdf({ ...e, nota_venta: n }, true).content);
    expect(contenido).toContain('Copia guardada en este dispositivo');
    expect(contenido).toContain(n.folio);
    expect(contenido).toContain(
      estado === 'borrador'
        ? 'No acredita'
        : estado === 'cancelada'
          ? 'Sin saldo exigible'
          : '$0.04',
    );
    expect(JSON.stringify(plantillaNotaVentaPdf({ ...e, nota_venta: n }).content)).not.toContain(
      'Copia guardada',
    );
  },
);
