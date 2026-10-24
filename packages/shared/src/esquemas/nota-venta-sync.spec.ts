import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { notaVentaOperacionSyncSchema, MAX_BYTES_CAPTURA_NOTA_VENTA } from './nota-venta-sync.js';
import { syncPushEntradaSchema } from './transversales.js';

function operacion() {
  return {
    op_id: crearId(),
    entidad: 'nota_venta',
    entidad_id: crearId(),
    tipo: 'nota_venta.crear',
    base_version: null,
    creada_en: '2026-10-23T12:00:00Z',
    datos: {
      captura: {
        cliente_id: crearId(),
        fecha_emision: '2026-10-23',
        condicion_pago: 'contado',
        partidas: [
          {
            orden: 0,
            descripcion: 'Servicio sintético',
            unidad: 'servicio',
            cantidad: '1.500',
            precio_unitario: '10.01',
            precio_incluye_iva: false,
            descuento_pct: '0.0000',
            tasa_impuesto: '0.1600',
          },
        ],
      },
    },
  };
}
it.each(['nota_venta.crear', 'nota_venta.actualizar'])(
  'conserva la captura y la identidad en %s',
  (tipo) => {
    const op = {
      ...operacion(),
      tipo,
      base_version: tipo === 'nota_venta.crear' ? null : 3,
    };
    const validada = notaVentaOperacionSyncSchema.parse(op);
    expect(validada).toMatchObject(op);
    expect(validada.datos.captura.partidas[0]).toMatchObject({
      cantidad: '1.500',
      precio_unitario: '10.01',
      tasa_impuesto: '0.1600',
      descuento_pct: '0.0000',
    });
    expect(syncPushEntradaSchema.parse({ operaciones: [validada] }).operaciones).toEqual([
      validada,
    ]);
  },
);
it('conserva vendedor, almacén, condición de pago y referencias históricas', () => {
  const op = operacion(),
    captura = {
      ...op.datos.captura,
      vendedor_id: crearId(),
      almacen_id: crearId(),
      condicion_pago: 'credito',
      notas: 'Entrega sintética por la tarde.',
      partidas: [
        { ...op.datos.captura.partidas[0]!, producto_id: crearId(), impuesto_id: crearId() },
      ],
    };
  expect(
    notaVentaOperacionSyncSchema.parse({ ...op, datos: { captura } }).datos.captura,
  ).toMatchObject(captura);
});
it.each([
  { tipo: 'nota_venta.crear', base_version: 1 },
  { tipo: 'nota_venta.actualizar', base_version: null },
  { tipo: 'nota_venta.actualizar', base_version: 0 },
  { tipo: 'nota_venta.actualizar', base_version: 1.5 },
  { tipo: 'nota_venta.actualizar', base_version: '3' },
  { tipo: 'nota_venta.actualizar', base_version: 2_147_483_648 },
  { tipo: 'nota_venta.emitir', base_version: 1 },
  { tipo: 'pago.crear', base_version: 1 },
  { tipo: 'nota_venta.cancelar', base_version: 1 },
  { tipo: 'nota_venta.convertir', base_version: 1 },
  { tipo: 'nota_venta_partida.crear' },
  { entidad: 'cotizacion' },
  { entidad: 'nota_venta_partida' },
  { entidad_id: '550e8400-e29b-41d4-a716-446655440000' },
  { op_id: 'id-local' },
  { creada_en: '2026-10-23' },
  { empresa_id: crearId() },
  { usuario_id: crearId() },
  { permisos: ['ventas.emitir'] },
])('rechaza sobre, acción o versión incompatibles: %o', (campos) => {
  expect(notaVentaOperacionSyncSchema.safeParse({ ...operacion(), ...campos }).success).toBe(false);
});
it.each([
  { id: crearId() },
  { empresa_id: crearId() },
  { creado_por: crearId() },
  { actualizado_por: crearId() },
  { version: 1 },
  { estado: 'emitida' },
  { pedido_id: crearId() },
  { fecha_vencimiento: '2026-10-24' },
  { total_pagado: '0.00' },
  { saldo: '0.00' },
  { estatus_cobro: 'pagada' },
  { cfdi_estado: 'timbrada' },
  { emitida_en: '2026-10-23T12:00:00Z' },
  { cotizacion_id: crearId() },
  { nota_venta_id: crearId() },
  { folio: 'NV-000001' },
  { folio_local: 'Borrador local' },
  { subtotal: '0.01' },
  { total: '0.01' },
  { cancelada_en: '2026-10-23T12:00:00Z' },
  { motivo_cancelacion: 'Motivo sintético' },
])('rechaza campos administrados por el servidor en la captura: %o', (campos) => {
  const op = operacion();
  expect(
    notaVentaOperacionSyncSchema.safeParse({
      ...op,
      datos: { captura: { ...op.datos.captura, ...campos } },
    }).success,
  ).toBe(false);
});
it.each([
  { id: crearId() },
  { empresa_id: crearId() },
  { nota_venta_id: crearId() },
  { cotizacion_partida_id: crearId() },
  { pedido_partida_id: crearId() },
  { cantidad_surtida: '1.500' },
  { costo_unitario: '0.01' },
  { importe: '0.01' },
  { impuesto_monto: '0.01' },
  { total_partida: '0.01' },
])('impide modificar costos, vínculos e importes calculados: %o', (campos) => {
  const op = operacion();
  expect(
    notaVentaOperacionSyncSchema.safeParse({
      ...op,
      datos: {
        captura: {
          ...op.datos.captura,
          partidas: [{ ...op.datos.captura.partidas[0]!, ...campos }],
        },
      },
    }).success,
  ).toBe(false);
});
it('exige cabecera y partidas completas también al editar', () => {
  const op = { ...operacion(), tipo: 'nota_venta.actualizar', base_version: 2 };
  for (const captura of [
    { notas: 'Cambio sintético' },
    { ...op.datos.captura, partidas: [] },
    { ...op.datos.captura, fecha_emision: undefined },
    { ...op.datos.captura, cliente_id: undefined },
  ])
    expect(notaVentaOperacionSyncSchema.safeParse({ ...op, datos: { captura } }).success).toBe(
      false,
    );
  expect(
    notaVentaOperacionSyncSchema.safeParse({ ...op, datos: { ...op.datos, partidas: [] } }).success,
  ).toBe(false);
});
it('reutiliza las restricciones REST de fechas y orden de partidas', () => {
  const op = operacion(),
    p = op.datos.captura.partidas[0]!;
  for (const campos of [
    { fecha_emision: '0000-10-23' },
    { fecha_emision: '2026-02-30' },
    { condicion_pago: 'diferido' },
    { almacen_id: 'almacen-local' },
    { partidas: [p, p] },
    { partidas: Array.from({ length: 101 }, (_, orden) => ({ ...p, orden })) },
  ])
    expect(
      notaVentaOperacionSyncSchema.safeParse({
        ...op,
        datos: { captura: { ...op.datos.captura, ...campos } },
      }).success,
    ).toBe(false);
  expect(
    notaVentaOperacionSyncSchema.safeParse({
      ...op,
      datos: { captura: { ...op.datos.captura, condicion_pago: 'credito' } },
    }).success,
  ).toBe(true);
});
it('rechaza números decimales, exento con IVA y desbordamiento de importes', () => {
  const op = operacion(),
    p = op.datos.captura.partidas[0]!;
  for (const campos of [
    { cantidad: 1.5 },
    { precio_unitario: 10.01 },
    { tasa_impuesto: 0.16 },
    { descuento_pct: 0 },
    { cantidad: '1.0001' },
    { precio_unitario: '0.001' },
    { descuento_pct: '100.0001' },
    { exento: true },
    { cantidad: '99999999999.999', precio_unitario: '999999999999.99' },
  ])
    expect(
      notaVentaOperacionSyncSchema.safeParse({
        ...op,
        datos: { captura: { ...op.datos.captura, partidas: [{ ...p, ...campos }] } },
      }).success,
    ).toBe(false);
});
it('admite exento explícito, descuento total y el máximo de cien partidas', () => {
  const op = operacion(),
    p = op.datos.captura.partidas[0]!;
  const partidas = Array.from({ length: 100 }, (_, orden) => ({
    ...p,
    orden,
    exento: true,
    tasa_impuesto: '0.0000',
    descuento_pct: '100.0000',
  }));
  expect(
    notaVentaOperacionSyncSchema.parse({
      ...op,
      datos: { captura: { ...op.datos.captura, partidas } },
    }).datos.captura.partidas,
  ).toEqual(partidas);
});
it('limita bytes UTF-8 sin recortar texto ni alterar la captura', () => {
  const op = operacion(),
    p = op.datos.captura.partidas[0]!;
  const captura = (letra: string) => ({
    ...op.datos.captura,
    partidas: Array.from({ length: 10 }, (_, orden) => ({
      ...p,
      orden,
      descripcion: letra.repeat(10000),
    })),
  });
  const pequena = captura('a'),
    grande = captura('é');
  expect(JSON.stringify(pequena).length).toBe(JSON.stringify(grande).length);
  expect(
    notaVentaOperacionSyncSchema.parse({ ...op, datos: { captura: pequena } }).datos.captura,
  ).toMatchObject(pequena);
  expect(new TextEncoder().encode(JSON.stringify({ captura: grande })).byteLength).toBeGreaterThan(
    MAX_BYTES_CAPTURA_NOTA_VENTA,
  );
  const resultado = notaVentaOperacionSyncSchema.safeParse({ ...op, datos: { captura: grande } });
  expect(resultado.success).toBe(false);
  if (!resultado.success)
    expect(resultado.error.issues).toContainEqual(
      expect.objectContaining({
        path: ['datos'],
        message:
          'La nota de venta ocupa demasiado espacio. Reduce el texto o las partidas antes de guardar.',
      }),
    );
  expect(grande.partidas[0]?.descripcion).toBe('é'.repeat(10000));
});
