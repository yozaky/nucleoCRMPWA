import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { pagoCopiaSyncSchema, pagoOperacionSyncSchema } from './pago-sync.js';
const id = crearId(),
  empresa = crearId(),
  autor = crearId();
it('exige captura completa e identidad local sin aceptar columnas del servidor', () => {
  const op = {
    op_id: crearId(),
    entidad: 'pago',
    entidad_id: id,
    tipo: 'pago.registrar',
    base_version: null,
    creada_en: '2026-10-25T12:00:00Z',
    datos: {
      captura: {
        cliente_id: crearId(),
        metodo_clave: 'efectivo',
        fecha_pago: '2026-10-25',
        monto: '0.01',
        aplicaciones: [],
      },
    },
  };
  expect(pagoOperacionSyncSchema.safeParse(op).success).toBe(true);
  for (const cambio of [
    { base_version: 1 },
    { tipo: 'pago.actualizar' },
    { entidad: 'cliente' },
    { datos: { captura: { ...op.datos.captura, empresa_id: crearId() } } },
    { datos: { captura: { ...op.datos.captura, monto: '0.00' } } },
  ])
    expect(pagoOperacionSyncSchema.safeParse({ ...op, ...cambio }).success).toBe(false);
  const cancelar = {
    ...op,
    tipo: 'pago.cancelar',
    base_version: 1,
    datos: { motivo_cancelacion: 'Captura duplicada' },
  };
  expect(pagoOperacionSyncSchema.safeParse(cancelar).success).toBe(true);
  for (const cambio of [
    { base_version: null },
    { datos: { motivo_cancelacion: '' } },
    { datos: { motivo_cancelacion: 'Prueba', version: 1 } },
  ])
    expect(pagoOperacionSyncSchema.safeParse({ ...cancelar, ...cambio }).success).toBe(false);
});
const meta = {
  empresa_id: empresa,
  creado_en: '2026-10-24T12:00:00.000Z',
  actualizado_en: '2026-10-24T12:00:00.000Z',
  creado_por: autor,
  actualizado_por: autor,
  version: 1,
};
const aplicacion = {
  ...meta,
  id: crearId(),
  pago_id: id,
  nota_venta_id: crearId(),
  monto_aplicado: '0.01',
  nota_folio: 'NV-000001',
};
const copia = {
  ...meta,
  id,
  eliminado_en: null,
  folio_recibo: 'REC-000001',
  cliente_id: crearId(),
  cliente_nombre: 'Cliente sintético',
  metodo_clave: 'efectivo',
  fecha_pago: '2026-10-24',
  monto: '0.03',
  monto_aplicado: '0.01',
  sin_aplicar: '0.02',
  referencia: null,
  comprobante_archivo_id: null,
  estado: 'aplicado',
  registrado_por: autor,
  cancelado_en: null,
  motivo_cancelacion: null,
  aplicaciones: [aplicacion],
};
it('conserva centavos, aplicaciones y copias históricas del recibo', () => {
  expect(pagoCopiaSyncSchema.parse(copia)).toEqual(copia);
  expect(
    pagoCopiaSyncSchema.parse({
      ...copia,
      estado: 'cancelado',
      monto_aplicado: '0.00',
      sin_aplicar: '0.00',
      cancelado_en: meta.actualizado_en,
      motivo_cancelacion: 'Captura duplicada sintética',
    }).aplicaciones,
  ).toEqual([aplicacion]);
});
it.each(['clave_idempotencia', 'solicitud_hash', 'token', 'cliente_correo'])(
  'rechaza el campo interno o ajeno %s',
  (campo) => {
    expect(
      pagoCopiaSyncSchema.safeParse({ ...copia, [campo]: 'contenido sintético' }).success,
    ).toBe(false);
  },
);
it('rechaza aplicaciones de otro recibo o empresa y notas repetidas', () => {
  for (const a of [
    { ...aplicacion, pago_id: crearId() },
    { ...aplicacion, empresa_id: crearId() },
  ])
    expect(pagoCopiaSyncSchema.safeParse({ ...copia, aplicaciones: [a] }).success).toBe(false);
  expect(
    pagoCopiaSyncSchema.safeParse({
      ...copia,
      aplicaciones: [aplicacion, { ...aplicacion, id: crearId() }],
    }).success,
  ).toBe(false);
});
it('rechaza identificadores de aplicación repetidos aunque correspondan a notas distintas', () => {
  expect(
    pagoCopiaSyncSchema.safeParse({
      ...copia,
      monto_aplicado: '0.02',
      sin_aplicar: '0.01',
      aplicaciones: [aplicacion, { ...aplicacion, nota_venta_id: crearId() }],
    }).success,
  ).toBe(false);
});
it('rechaza diferencias de un centavo, bajas con datos y cancelaciones sin motivo', () => {
  for (const cambio of [
    { sin_aplicar: '0.01' },
    { monto_aplicado: '0.02' },
    { eliminado_en: meta.actualizado_en },
    {
      estado: 'cancelado',
      monto_aplicado: '0.00',
      sin_aplicar: '0.00',
      cancelado_en: meta.actualizado_en,
      motivo_cancelacion: null,
    },
  ])
    expect(pagoCopiaSyncSchema.safeParse({ ...copia, ...cambio }).success).toBe(false);
});
it('acota a cien aplicaciones y valida el detalle anidado sin aceptar propiedades extra', () => {
  expect(
    pagoCopiaSyncSchema.safeParse({
      ...copia,
      aplicaciones: Array.from({ length: 101 }, () => aplicacion),
    }).success,
  ).toBe(false);
  expect(
    pagoCopiaSyncSchema.safeParse({ ...copia, aplicaciones: [{ ...aplicacion, costo: '0.01' }] })
      .success,
  ).toBe(false);
});
