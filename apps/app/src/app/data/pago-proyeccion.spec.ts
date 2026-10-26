import { expect, it } from 'vitest';
import { crearId } from 'shared';
import { proyectarPagoLocal } from './pago-proyeccion.js';
function datos() {
  const contexto = {
    empresa_id: crearId(),
    usuario_id: crearId(),
    membresia_id: crearId(),
    epoca: crearId(),
  };
  const notas = ['0.01', '10.01', '20.01'].map((saldo, i) => ({
    id: crearId(),
    folio: 'NV-00000' + (i + 1),
    saldo,
  }));
  return {
    entrada: {
      cliente_id: crearId(),
      monto: '30.04',
      fecha_pago: '2026-10-25',
      metodo_clave: 'efectivo',
      aplicaciones: notas.map((n) => ({ nota_venta_id: n.id, monto_aplicado: n.saldo })),
    },
    opciones: {
      contexto,
      id: crearId(),
      fecha: '2026-10-25T12:00:00Z',
      cliente_nombre: 'Cliente sintético',
      notas,
    },
  };
}
it('conserva centavos de tres aplicaciones y saldo a favor sin alterar notas', () => {
  const p = datos(),
    antes = structuredClone(p.opciones.notas);
  const d = proyectarPagoLocal(p.entrada, p.opciones);
  expect(d.id).toBe(p.opciones.id);
  expect(d.folio_recibo).toBe('Recibo local');
  expect(d.monto_aplicado).toBe('30.03');
  expect(d.sin_aplicar).toBe('0.01');
  expect(d.aplicaciones.map((a) => a.nota_folio)).toEqual(antes.map((n) => n.folio));
  expect(p.opciones.notas).toEqual(antes);
});
it('puede conservar todo el monto sin aplicar', () => {
  const p = datos(),
    d = proyectarPagoLocal({ ...p.entrada, aplicaciones: [] }, p.opciones);
  expect(d.monto_aplicado).toBe('0.00');
  expect(d.sin_aplicar).toBe('30.04');
});
it.each(['exceso', 'ajena', 'repetida'])('rechaza aplicación %s', (caso) => {
  const p = datos(),
    a = p.entrada.aplicaciones[0]!;
  const aplicaciones =
    caso === 'exceso'
      ? [{ ...a, monto_aplicado: '0.02' }]
      : caso === 'ajena'
        ? [{ ...a, nota_venta_id: crearId() }]
        : [a, a];
  expect(() => proyectarPagoLocal({ ...p.entrada, aplicaciones }, p.opciones)).toThrow();
});
