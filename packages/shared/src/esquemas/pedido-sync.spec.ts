import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { pedidoOperacionSyncSchema, MAX_BYTES_CAPTURA_PEDIDO } from './pedido-sync.js';
import { syncPushEntradaSchema } from './transversales.js';

function operacion() {
  return {
    op_id: crearId(),
    entidad: 'pedido',
    entidad_id: crearId(),
    tipo: 'pedido.crear',
    base_version: null,
    creada_en: '2026-10-23T12:00:00Z',
    datos: {
      captura: {
        cliente_id: crearId(),
        fecha_pedido: '2026-10-23',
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
it.each(['pedido.crear', 'pedido.actualizar'])(
  'conserva la captura y la identidad en %s',
  (tipo) => {
    const op = {
      ...operacion(),
      tipo,
      base_version: tipo === 'pedido.crear' ? null : 3,
    };
    const validada = pedidoOperacionSyncSchema.parse(op);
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
it('conserva vendedor, dirección, fechas, notas y referencias de producto e impuesto', () => {
  const op = operacion(),
    captura = {
      ...op.datos.captura,
      vendedor_id: crearId(),
      direccion_entrega_id: crearId(),
      entrega_estimada: '2026-10-24',
      notas: 'Entrega sintética por la tarde.',
      partidas: [
        { ...op.datos.captura.partidas[0]!, producto_id: crearId(), impuesto_id: crearId() },
      ],
    };
  expect(
    pedidoOperacionSyncSchema.parse({ ...op, datos: { captura } }).datos.captura,
  ).toMatchObject(captura);
});
it.each([
  { tipo: 'pedido.crear', base_version: 1 },
  { tipo: 'pedido.actualizar', base_version: null },
  { tipo: 'pedido.actualizar', base_version: 0 },
  { tipo: 'pedido.actualizar', base_version: 1.5 },
  { tipo: 'pedido.actualizar', base_version: '3' },
  { tipo: 'pedido.actualizar', base_version: 2_147_483_648 },
  { tipo: 'pedido.confirmar', base_version: 1 },
  { tipo: 'pedido.surtir', base_version: 1 },
  { tipo: 'pedido.cancelar', base_version: 1 },
  { tipo: 'pedido.convertir', base_version: 1 },
  { tipo: 'pedido_partida.crear' },
  { entidad: 'cotizacion' },
  { entidad: 'pedido_partida' },
  { entidad_id: '550e8400-e29b-41d4-a716-446655440000' },
  { op_id: 'id-local' },
  { creada_en: '2026-10-23' },
  { empresa_id: crearId() },
  { usuario_id: crearId() },
  { permisos: ['ventas.cotizar'] },
])('rechaza sobre, acción o versión incompatibles: %o', (campos) => {
  expect(pedidoOperacionSyncSchema.safeParse({ ...operacion(), ...campos }).success).toBe(false);
});
it.each([
  { id: crearId() },
  { empresa_id: crearId() },
  { creado_por: crearId() },
  { actualizado_por: crearId() },
  { version: 1 },
  { estado: 'confirmado' },
  { cotizacion_id: crearId() },
  { nota_venta_id: crearId() },
  { folio: 'PED-000001' },
  { folio_local: 'Borrador local' },
  { subtotal: '0.01' },
  { total: '0.01' },
  { cancelado_en: '2026-10-23T12:00:00Z' },
  { motivo_cancelacion: 'Motivo sintético' },
])('rechaza campos administrados por el servidor en la captura: %o', (campos) => {
  const op = operacion();
  expect(
    pedidoOperacionSyncSchema.safeParse({
      ...op,
      datos: { captura: { ...op.datos.captura, ...campos } },
    }).success,
  ).toBe(false);
});
it.each([
  { id: crearId() },
  { empresa_id: crearId() },
  { pedido_id: crearId() },
  { cotizacion_partida_id: crearId() },
  { cantidad_surtida: '1.500' },
  { costo_unitario: '0.01' },
  { importe: '0.01' },
  { impuesto_monto: '0.01' },
  { total_partida: '0.01' },
])('impide modificar surtidos, vínculos e importes calculados: %o', (campos) => {
  const op = operacion();
  expect(
    pedidoOperacionSyncSchema.safeParse({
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
  const op = { ...operacion(), tipo: 'pedido.actualizar', base_version: 2 };
  for (const captura of [
    { notas: 'Cambio sintético' },
    { ...op.datos.captura, partidas: [] },
    { ...op.datos.captura, fecha_pedido: undefined },
    { ...op.datos.captura, cliente_id: undefined },
  ])
    expect(pedidoOperacionSyncSchema.safeParse({ ...op, datos: { captura } }).success).toBe(false);
  expect(
    pedidoOperacionSyncSchema.safeParse({ ...op, datos: { ...op.datos, partidas: [] } }).success,
  ).toBe(false);
});
it('reutiliza las restricciones REST de fechas y orden de partidas', () => {
  const op = operacion(),
    p = op.datos.captura.partidas[0]!;
  for (const campos of [
    { fecha_pedido: '0000-10-23' },
    { fecha_pedido: '2026-02-30' },
    { entrega_estimada: '0000-10-23' },
    { entrega_estimada: '2026-10-22' },
    { partidas: [p, p] },
    { partidas: Array.from({ length: 101 }, (_, orden) => ({ ...p, orden })) },
  ])
    expect(
      pedidoOperacionSyncSchema.safeParse({
        ...op,
        datos: { captura: { ...op.datos.captura, ...campos } },
      }).success,
    ).toBe(false);
  expect(
    pedidoOperacionSyncSchema.safeParse({
      ...op,
      datos: { captura: { ...op.datos.captura, entrega_estimada: '2026-10-23' } },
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
      pedidoOperacionSyncSchema.safeParse({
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
    pedidoOperacionSyncSchema.parse({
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
    pedidoOperacionSyncSchema.parse({ ...op, datos: { captura: pequena } }).datos.captura,
  ).toMatchObject(pequena);
  expect(new TextEncoder().encode(JSON.stringify({ captura: grande })).byteLength).toBeGreaterThan(
    MAX_BYTES_CAPTURA_PEDIDO,
  );
  const resultado = pedidoOperacionSyncSchema.safeParse({ ...op, datos: { captura: grande } });
  expect(resultado.success).toBe(false);
  if (!resultado.success)
    expect(resultado.error.issues).toContainEqual(
      expect.objectContaining({
        path: ['datos'],
        message:
          'El pedido ocupa demasiado espacio. Reduce el texto o las partidas antes de guardar.',
      }),
    );
  expect(grande.partidas[0]?.descripcion).toBe('é'.repeat(10000));
});
