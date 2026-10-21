import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  cotizacionCrearEntradaSchema,
  cotizacionActualizarEntradaSchema,
  cotizacionesConsultaSchema,
} from './cotizaciones.js';
const partida = {
  orden: 0,
  descripcion: 'Venta sintética',
  unidad: 'Pieza',
  cantidad: '1.500',
  precio_unitario: '0.03',
  precio_incluye_iva: false,
  descuento_pct: '0',
  tasa_impuesto: '0.16',
};
const entrada = () => ({ cliente_id: crearId(), fecha_emision: '2026-10-20', partidas: [partida] });
it('rechaza ids internos, estado y totales enviados por el cliente', () => {
  for (const campos of [
    { id: crearId() },
    { empresa_id: crearId() },
    { total: '0.01' },
    { estado: 'aceptada' },
  ])
    expect(cotizacionCrearEntradaSchema.safeParse({ ...entrada(), ...campos }).success).toBe(false);
  expect(
    cotizacionCrearEntradaSchema.safeParse({
      ...entrada(),
      partidas: [{ ...partida, id: crearId() }],
    }).success,
  ).toBe(false);
});
it('acota partidas y exige orden único, vigencia válida y al menos un cambio', () => {
  expect(
    cotizacionCrearEntradaSchema.safeParse({
      ...entrada(),
      partidas: Array.from({ length: 101 }, (_, orden) => ({ ...partida, orden })),
    }).success,
  ).toBe(false);
  expect(
    cotizacionCrearEntradaSchema.safeParse({ ...entrada(), partidas: [partida, partida] }).success,
  ).toBe(false);
  expect(
    cotizacionCrearEntradaSchema.safeParse({ ...entrada(), vigencia_hasta: '2026-10-19' }).success,
  ).toBe(false);
  expect(cotizacionActualizarEntradaSchema.safeParse({ version: 1 }).success).toBe(false);
  expect(cotizacionesConsultaSchema.parse({})).toMatchObject({ limit: 50 });
});
it('conserva precisión, descuento total y exento explícito', () => {
  expect(
    cotizacionCrearEntradaSchema.parse({
      ...entrada(),
      partidas: [{ ...partida, descuento_pct: '100.0000', tasa_impuesto: '0', exento: true }],
    }).partidas[0],
  ).toMatchObject({ descuento_pct: '100.0000', exento: true });
  expect(
    cotizacionCrearEntradaSchema.safeParse({
      ...entrada(),
      partidas: [{ ...partida, cantidad: '99999999999.999', precio_unitario: '999999999999.99' }],
    }).success,
  ).toBe(false);
});
