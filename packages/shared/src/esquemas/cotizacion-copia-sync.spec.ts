import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { cotizacionCopiaSyncSchema } from './cotizacion-sync.js';
function copia() {
  const empresa_id = crearId(),
    id = crearId();
  const meta = {
    empresa_id,
    creado_en: '2026-10-21T12:00:00Z',
    actualizado_en: '2026-10-21T12:00:00Z',
    creado_por: null,
    actualizado_por: null,
    eliminado_en: null,
    version: 1,
  };
  return {
    ...meta,
    id,
    folio: 'COT-000001',
    folio_local: 'Borrador local',
    cliente_id: crearId(),
    cliente_nombre: 'Cliente sintético',
    vendedor_id: null,
    oportunidad_id: null,
    fecha_emision: '2026-10-21',
    vigencia_hasta: null,
    moneda: 'MXN',
    estado: 'borrador',
    subtotal: '15.02',
    descuento_total: '0.00',
    impuestos_total: '2.40',
    total: '17.42',
    condiciones: null,
    notas_internas: null,
    pdf_archivo_id: null,
    enviada_en: null,
    aceptada_en: null,
    nota_venta_id: null,
    partidas: [
      {
        ...meta,
        id: crearId(),
        cotizacion_id: id,
        orden: 0,
        producto_id: null,
        descripcion: 'Servicio histórico',
        unidad: 'servicio',
        cantidad: '1.500',
        precio_unitario: '10.01',
        precio_incluye_iva: false,
        descuento_pct: '0.0000',
        impuesto_id: null,
        tasa_impuesto: '0.1600',
        exento: false,
        importe: '15.02',
        impuesto_monto: '2.40',
        total_partida: '17.42',
      },
    ],
  };
}
it('conserva una copia histórica completa con centavos y folio oficial', () => {
  const entrada = copia();
  expect(cotizacionCopiaSyncSchema.parse(entrada)).toMatchObject(entrada);
});
it.each([
  { empresa_id: crearId() },
  { cotizacion_id: crearId() },
  { eliminado_en: '2026-10-21T13:00:00Z' },
])('rechaza partidas ajenas o retiradas: %o', (campos) => {
  const entrada = copia();
  expect(
    cotizacionCopiaSyncSchema.safeParse({
      ...entrada,
      partidas: entrada.partidas.map((p) => ({ ...p, ...campos })),
    }).success,
  ).toBe(false);
});
it('rechaza ids y órdenes repetidos en una copia', () => {
  const entrada = copia();
  const primera = entrada.partidas[0]!;
  for (const segunda of [
    { ...primera, orden: 1 },
    { ...primera, id: crearId() },
  ])
    expect(
      cotizacionCopiaSyncSchema.safeParse({ ...entrada, partidas: [primera, segunda] }).success,
    ).toBe(false);
});
it.each(['subtotal', 'descuento_total', 'impuestos_total', 'total'])(
  'rechaza %s distinto de las partidas',
  (campo) => {
    expect(cotizacionCopiaSyncSchema.safeParse({ ...copia(), [campo]: '1.00' }).success).toBe(
      false,
    );
  },
);
it('una cotización retirada o con datos personales adicionales no es una copia visible', () => {
  expect(
    cotizacionCopiaSyncSchema.safeParse({ ...copia(), eliminado_en: '2026-10-21T13:00:00Z' })
      .success,
  ).toBe(false);
  expect(
    cotizacionCopiaSyncSchema.safeParse({ ...copia(), cliente_correo: 'sintetico@ejemplo.invalid' })
      .success,
  ).toBe(false);
});

it('rechaza importes por partida incoherentes aunque el encabezado sea correcto', () => {
  const entrada = copia();
  const p = entrada.partidas[0]!;
  expect(
    cotizacionCopiaSyncSchema.safeParse({
      ...entrada,
      partidas: [{ ...p, importe: '14.02', impuesto_monto: '3.40' }],
    }).success,
  ).toBe(false);
});
it('un cálculo fuera de rango produce un error de validación controlado', () => {
  const entrada = copia();
  const p = entrada.partidas[0]!;
  expect(
    cotizacionCopiaSyncSchema.safeParse({
      ...entrada,
      partidas: [{ ...p, cantidad: '99999999999.999', precio_unitario: '999999999999.99' }],
    }).success,
  ).toBe(false);
});
