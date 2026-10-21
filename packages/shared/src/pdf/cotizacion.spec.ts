import { expect, it } from 'vitest';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { cotizacionPdfEntradaSchema, plantillaCotizacionPdf } from './cotizacion.js';
function entrada() {
  const { descuento_monto, ...p } = calcularPartida({
    cantidad: '1.500',
    precio_unitario: '0.03',
    precio_incluye_iva: false,
    descuento_pct: '0',
    tasa_impuesto: '0.16',
  });
  void descuento_monto;
  const partidas = [
    { ...p, descripcion: 'Servicio sintético con acentos: México', unidad: 'Servicio' },
  ];
  return {
    empresa: { nombre: 'Empresa sintética' },
    cliente: { nombre: 'Cliente sintético' },
    cotizacion: {
      folio: 'COT-000042',
      estado: 'borrador' as const,
      fecha_emision: '2026-10-21',
      vigencia_hasta: null,
      moneda: 'MXN' as const,
      condiciones: 'Entrega acordada.',
      ...calcularTotales(partidas),
    },
    partidas,
  };
}
it('conserva centavos y usa un contrato mínimo sin información interna', () => {
  const e = entrada(),
    d = plantillaCotizacionPdf(e);
  expect(e.cotizacion.total).toBe('0.06');
  expect(JSON.stringify(d.content)).toContain('$0.06');
  expect(d.pageSize).toBe('LETTER');
  const privada = { ...e, cotizacion: { ...e.cotizacion, notas_internas: 'Privado' } };
  expect(() => plantillaCotizacionPdf(privada)).toThrow();
  expect(() =>
    cotizacionPdfEntradaSchema.parse({
      ...e,
      partidas: [{ ...e.partidas[0], costo_unitario: '1.00' }],
    }),
  ).toThrow();
});
it.each(['subtotal', 'impuestos_total', 'descuento_total', 'total'] as const)(
  'rechaza %s manipulado',
  (campo) => {
    const e = entrada();
    expect(() =>
      plantillaCotizacionPdf({ ...e, cotizacion: { ...e.cotizacion, [campo]: '999.99' } }),
    ).toThrow();
  },
);
it.each(['importe', 'impuesto_monto', 'total_partida'] as const)(
  'rechaza %s histórico distinto del cálculo',
  (campo) => {
    const e = entrada();
    expect(() =>
      cotizacionPdfEntradaSchema.parse({
        ...e,
        partidas: [{ ...e.partidas[0], [campo]: '999.99' }],
      }),
    ).toThrow();
  },
);
it('admite cien partidas y condiciones extensas sin perder el contenido', () => {
  const e = entrada(),
    p = e.partidas[0]!;
  const partidas = Array.from({ length: 100 }, (_, i) => ({
    ...p,
    descripcion: `Partida ${i + 1}. ${'Descripción acordada. '.repeat(100)}`,
  }));
  const d = plantillaCotizacionPdf({
    ...e,
    cotizacion: {
      ...e.cotizacion,
      condiciones: 'Condiciones acordadas. '.repeat(100),
      ...calcularTotales(partidas),
    },
    partidas,
  });
  expect(JSON.stringify(d.content)).toContain('Partida 100.');
  expect(JSON.stringify(d.content)).toContain('Condiciones acordadas.');
});
it('admite IVA cero y exento, pero rechaza exento con tasa', () => {
  const e = entrada(),
    { descuento_monto, ...p } = calcularPartida({
      ...e.partidas[0]!,
      tasa_impuesto: '0',
      exento: true,
    });
  void descuento_monto;
  const partidas = [{ ...p, descripcion: 'Servicio exento', unidad: 'Servicio' }],
    exenta = { ...e, cotizacion: { ...e.cotizacion, ...calcularTotales(partidas) }, partidas };
  expect(JSON.stringify(plantillaCotizacionPdf(exenta).content)).toContain('Exento');
  expect(() =>
    cotizacionPdfEntradaSchema.parse({
      ...exenta,
      partidas: [{ ...partidas[0], tasa_impuesto: '0.16' }],
    }),
  ).toThrow();
});
