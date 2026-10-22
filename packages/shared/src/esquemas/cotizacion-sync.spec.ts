import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { cotizacionOperacionSyncSchema } from './cotizacion-sync.js';

function operacion() {
  return {
    op_id: crearId(),
    entidad: 'cotizacion',
    entidad_id: crearId(),
    tipo: 'cotizacion.crear',
    base_version: null,
    creada_en: '2026-10-21T12:00:00Z',
    datos: {
      captura: {
        cliente_id: crearId(),
        fecha_emision: '2026-10-21',
        partidas: [
          {
            orden: 0,
            descripcion: 'Servicio sintético',
            unidad: 'servicio',
            cantidad: '1.500',
            precio_unitario: '10.01',
            precio_incluye_iva: false,
            descuento_pct: '0',
            tasa_impuesto: '0.16',
          },
        ],
      },
    },
  };
}
it('conserva identidad y captura completa sin redondear cantidades ni precios', () => {
  const op = operacion();
  expect(cotizacionOperacionSyncSchema.parse(op)).toMatchObject(op);
  expect(
    cotizacionOperacionSyncSchema.parse({ ...op, tipo: 'cotizacion.actualizar', base_version: 3 })
      .base_version,
  ).toBe(3);
});
it('limita bytes UTF-8 de la captura y no solo el número de caracteres', () => {
  const op = operacion(),
    p = op.datos.captura.partidas[0]!;
  const grande = (letra: string) => ({
    ...op,
    datos: {
      captura: {
        ...op.datos.captura,
        partidas: Array.from({ length: 10 }, (_, orden) => ({
          ...p,
          orden,
          descripcion: letra.repeat(10000),
        })),
      },
    },
  });
  expect(cotizacionOperacionSyncSchema.safeParse(grande('a')).success).toBe(true);
  expect(cotizacionOperacionSyncSchema.safeParse(grande('é')).success).toBe(false);
});
it.each([
  { tipo: 'cotizacion.crear', base_version: 1 },
  { tipo: 'cotizacion.actualizar', base_version: null },
  { tipo: 'cotizacion.enviar', base_version: 1 },
  { entidad: 'pedido' },
])('rechaza operaciones o versiones incompatibles: %o', (campos) => {
  expect(cotizacionOperacionSyncSchema.safeParse({ ...operacion(), ...campos }).success).toBe(
    false,
  );
});
it.each([
  { empresa_id: crearId() },
  { estado: 'enviada' },
  { folio: 'COT-000001' },
  { total: '0.01' },
  { creado_por: crearId() },
])('rechaza campos del servidor en la captura: %o', (campos) => {
  const op = operacion();
  op.datos.captura = { ...op.datos.captura, ...campos };
  expect(cotizacionOperacionSyncSchema.safeParse(op).success).toBe(false);
});
it('no acepta ediciones parciales ni entradas sin partidas', () => {
  const op = operacion();
  expect(
    cotizacionOperacionSyncSchema.safeParse({
      ...op,
      datos: { captura: { condiciones: 'Entrega sintética' } },
    }).success,
  ).toBe(false);
  expect(
    cotizacionOperacionSyncSchema.safeParse({
      ...op,
      datos: { captura: { ...op.datos.captura, partidas: [] } },
    }).success,
  ).toBe(false);
  expect(
    cotizacionOperacionSyncSchema.safeParse({ ...op, datos: { ...op.datos, partidas: [] } })
      .success,
  ).toBe(false);
});
