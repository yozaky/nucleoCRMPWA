import { expect, it } from 'vitest';
import {
  cotizacionCapturaPdfSchema,
  cotizacionCapturaParaPdf,
  plantillaCotizacionCapturaPdf,
} from './captura-cotizacion.js';
function entrada() {
  const id = '019a0000-0000-7000-8000-000000000009';
  return {
    empresa: { nombre: 'Negocio sintético' },
    cliente: { id, nombre: 'Cliente sintético' },
    captura: {
      cliente_id: id,
      fecha_emision: '2026-10-21',
      vigencia_hasta: null,
      condiciones: 'Entrega acordada.',
      notas_internas: 'RESERVADO SINTETICO',
      partidas: [
        {
          orden: 0,
          descripcion: 'Servicio sintético',
          unidad: 'Servicio',
          cantidad: '1.500',
          precio_unitario: '0.03',
          precio_incluye_iva: false,
          descuento_pct: '0',
          tasa_impuesto: '0.16',
        },
      ],
    },
  };
}
it('recalcula centavos, conserva captura y marca borrador sin folio', () => {
  const e = entrada(),
    antes = structuredClone(e),
    d = cotizacionCapturaParaPdf(e);
  expect(e).toEqual(antes);
  expect(d.cotizacion.total).toBe('0.06');
  expect(d.cotizacion.folio).toBe('Borrador local');
  expect(JSON.stringify(plantillaCotizacionCapturaPdf(e).content)).toContain(
    'No tiene folio oficial',
  );
});
it('excluye notas internas e identificadores del contrato compartido', () => {
  const s = JSON.stringify(cotizacionCapturaParaPdf(entrada()));
  for (const privado of [
    'RESERVADO',
    'cliente_id',
    'empresa_id',
    'creado_por',
    'producto_id',
    'costo_unitario',
  ])
    expect(s).not.toContain(privado);
});
it('rechaza un nombre que corresponde a otro cliente', () => {
  const e = entrada();
  expect(() =>
    cotizacionCapturaParaPdf({
      ...e,
      cliente: { ...e.cliente, id: '019a0000-0000-7000-8000-000000000008' },
    }),
  ).toThrow();
});
it('rechaza partidas incompletas y campos ajenos a la captura', () => {
  const e = entrada();
  expect(() =>
    cotizacionCapturaParaPdf({ ...e, captura: { ...e.captura, partidas: [] } }),
  ).toThrow();
  expect(
    cotizacionCapturaPdfSchema.safeParse({
      ...e,
      captura: { ...e.captura, partidas: [{ ...e.captura.partidas[0]!, costo_unitario: '1.00' }] },
    }).success,
  ).toBe(false);
});
it('conserva IVA incluido, exento y descuento exacto', () => {
  const e = entrada(),
    p = e.captura.partidas[0]!;
  const d = cotizacionCapturaParaPdf({
    ...e,
    captura: {
      ...e.captura,
      partidas: [
        {
          ...p,
          precio_unitario: '100',
          cantidad: '1.5',
          descuento_pct: '10',
          precio_incluye_iva: true,
        },
        { ...p, orden: 1, tasa_impuesto: '0', exento: true },
      ],
    },
  });
  expect(d.cotizacion.total).toBe('135.05');
  expect(d.cotizacion.descuento_total).toBe('15.00');
  expect(d.partidas[1]?.exento).toBe(true);
});
