import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { notaVentaCopiaSyncSchema, conservaOrigenNotaVenta } from './nota-venta-sync.js';
import { notaVentaCrearEntradaSchema } from './notas-venta.js';

function copia() {
  const empresa_id = crearId(),
    id = crearId();
  const meta = {
    empresa_id,
    creado_en: '2026-10-23T12:00:00Z',
    actualizado_en: '2026-10-23T12:00:00Z',
    creado_por: null,
    actualizado_por: null,
    eliminado_en: null,
    version: 1,
  };
  return {
    ...meta,
    id,
    folio: 'NV-000001',
    folio_local: null,
    cliente_id: crearId(),
    cliente_nombre: 'Cliente sintético',
    vendedor_id: null,
    cotizacion_id: null,
    pedido_id: null,
    almacen_id: null,
    fecha_emision: '2026-10-23',
    fecha_vencimiento: null,
    condicion_pago: 'contado',
    emitida_en: null,
    total_pagado: '0.00',
    saldo: '0.00',
    estatus_cobro: 'pendiente',
    cfdi_estado: 'sin_factura',
    moneda: 'MXN',
    estado: 'borrador',
    subtotal: '15.02',
    descuento_total: '0.00',
    impuestos_total: '2.40',
    total: '17.42',
    notas: null,
    cancelada_en: null,
    motivo_cancelacion: null,
    partidas: [
      {
        ...meta,
        id: crearId(),
        nota_venta_id: id,
        pedido_partida_id: null,
        cotizacion_partida_id: null,
        orden: 0,
        producto_id: null,
        descripcion: 'Servicio histórico sintético',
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

function emitida() {
  return {
    ...copia(),
    estado: 'emitida',
    emitida_en: '2026-10-23T13:00:00Z',
    fecha_vencimiento: '2026-10-23',
    saldo: '17.42',
  };
}
function capturaDeOrigen() {
  const base = copia();
  const d = notaVentaCopiaSyncSchema.parse({
    ...base,
    cotizacion_id: crearId(),
    partidas: base.partidas.map((p) => ({ ...p, cotizacion_partida_id: crearId() })),
  });
  const campos = [
    'orden',
    'producto_id',
    'descripcion',
    'unidad',
    'cantidad',
    'precio_unitario',
    'precio_incluye_iva',
    'descuento_pct',
    'impuesto_id',
    'tasa_impuesto',
    'exento',
  ];
  const captura = notaVentaCrearEntradaSchema.parse({
    cliente_id: d.cliente_id,
    fecha_emision: d.fecha_emision,
    condicion_pago: d.condicion_pago,
    partidas: d.partidas.map((p) =>
      Object.fromEntries(Object.entries(p).filter(([k]) => campos.includes(k))),
    ),
  });
  return { d, captura };
}
it('conserva origen ante decimales equivalentes, opcionales omitidos y cambios de cabecera', () => {
  const { d, captura } = capturaDeOrigen();
  const p = captura.partidas[0]!;
  expect(
    conservaOrigenNotaVenta(d, {
      ...captura,
      notas: 'Fecha acordada',
      fecha_emision: '2026-10-24',
      partidas: [{ ...p, cantidad: '1.5', descuento_pct: '0', tasa_impuesto: '0.16' }],
    }),
  ).toBe(true);
});
it.each([
  { descripcion: 'Otra descripción' },
  { unidad: 'Otra unidad' },
  { cantidad: '2.000' },
  { precio_unitario: '10.02' },
  { descuento_pct: '10' },
  { tasa_impuesto: '0.0800' },
  { precio_incluye_iva: true },
  { producto_id: crearId() },
  { impuesto_id: crearId() },
  { orden: 1 },
])('rechaza modificar una partida histórica de origen: %o', (campos) => {
  const { d, captura } = capturaDeOrigen();
  expect(
    conservaOrigenNotaVenta(d, { ...captura, partidas: [{ ...captura.partidas[0]!, ...campos }] }),
  ).toBe(false);
});
it('conserva el borrador completo y los metadatos históricos sin costos', () => {
  const d = copia();
  expect(notaVentaCopiaSyncSchema.parse(d)).toEqual(d);
});
it.each([
  {},
  { condicion_pago: 'credito', fecha_vencimiento: '2026-10-30' },
  { total_pagado: '5.00', saldo: '12.42', estatus_cobro: 'parcial' },
  { total_pagado: '17.42', saldo: '0.00', estatus_cobro: 'pagada' },
  { estatus_cobro: 'vencida' },
  {
    estado: 'cancelada',
    saldo: '0.00',
    cancelada_en: '2026-10-24T12:00:00Z',
    motivo_cancelacion: 'Cancelación sintética',
  },
])('conserva emisión y cobro coherentes: %o', (campos) => {
  const d = { ...emitida(), ...campos };
  expect(notaVentaCopiaSyncSchema.parse(d)).toEqual(d);
});
it('conserva origen de pedido y cotización sin requerir sus descargas', () => {
  const d = copia();
  const entrada = {
    ...d,
    pedido_id: crearId(),
    cotizacion_id: crearId(),
    partidas: d.partidas.map((p) => ({
      ...p,
      pedido_partida_id: crearId(),
      cotizacion_partida_id: crearId(),
      version: 4,
    })),
  };
  expect(notaVentaCopiaSyncSchema.parse(entrada)).toEqual(entrada);
});
it('conserva una nota emitida sin importe como pagada, sin inventar un abono', () => {
  const d = emitida();
  const partidas = d.partidas.map((p) => {
    const base = { ...p, precio_unitario: '0.00' };
    const { importe, impuesto_monto, total_partida } = calcularPartida(base);
    return { ...base, importe, impuesto_monto, total_partida };
  });
  const entrada = {
    ...d,
    ...calcularTotales(partidas),
    partidas,
    saldo: '0.00',
    estatus_cobro: 'pagada',
  };
  expect(notaVentaCopiaSyncSchema.parse(entrada)).toEqual(entrada);
});
it.each([
  { saldo: '17.41' },
  { total_pagado: '5.00' },
  { total_pagado: '18.00', saldo: '-0.58' },
  { saldo: '0.00' },
  { estatus_cobro: 'pagada' },
  { estatus_cobro: 'parcial' },
  { total_pagado: '5.00', saldo: '12.42', estatus_cobro: 'pendiente' },
  { emitida_en: null },
  { fecha_vencimiento: null },
  { fecha_vencimiento: '2026-10-22' },
  { fecha_vencimiento: '2026-10-24' },
  { fecha_vencimiento: '0000-10-23' },
  { estado: 'borrador' },
  { cancelada_en: '2026-10-24T12:00:00Z' },
  { estado: 'cancelada', saldo: '0.00' },
  {
    estado: 'cancelada',
    saldo: '0.00',
    cancelada_en: '2026-10-24T12:00:00Z',
    motivo_cancelacion: ' ',
  },
  {
    estado: 'cancelada',
    saldo: '0.00',
    cancelada_en: '2026-10-24T12:00:00Z',
    motivo_cancelacion: 'a'.repeat(1001),
  },
])('rechaza datos incompatibles de emisión, cancelación o saldo: %o', (campos) => {
  expect(notaVentaCopiaSyncSchema.safeParse({ ...emitida(), ...campos }).success).toBe(false);
});
it.each([
  { saldo: '1.00' },
  { total_pagado: '1.00' },
  { estatus_cobro: 'pagada' },
  { emitida_en: '2026-10-23T12:00:00Z' },
  { fecha_vencimiento: '2026-10-23' },
  { eliminado_en: '2026-10-23T12:00:00Z' },
  { fecha_emision: '0000-10-23' },
  { cliente_correo: 'sintetico@ejemplo.invalid' },
  { cliente_telefono: '+525500000001' },
  { cliente_rfc: 'XAXX010101000' },
  { clave_emision: 'interno' },
  { version_emision: 1 },
  { partidas: [] },
  { partidas: undefined },
])('rechaza un borrador con información adicional o incompleta: %o', (campos) => {
  expect(notaVentaCopiaSyncSchema.safeParse({ ...copia(), ...campos }).success).toBe(false);
});
it.each([
  { empresa_id: crearId() },
  { nota_venta_id: crearId() },
  { eliminado_en: '2026-10-23T12:00:00Z' },
  { pedido_partida_id: crearId() },
  { cotizacion_partida_id: crearId() },
  { costo_unitario: '1.00' },
  { costo_unitario: null },
  { costo_unitario: undefined },
  { importe: '1.00' },
  { impuesto_monto: '1.00' },
  { total_partida: '1.00' },
])('rechaza partidas ajenas, costos y valores incoherentes: %o', (campos) => {
  const d = copia();
  expect(
    notaVentaCopiaSyncSchema.safeParse({
      ...d,
      partidas: d.partidas.map((p) => ({ ...p, ...campos })),
    }).success,
  ).toBe(false);
});
it.each(['id', 'orden'] as const)('rechaza %s duplicado', (campo) => {
  const d = copia(),
    p = d.partidas[0]!;
  const partidas = [p, { ...p, id: crearId(), orden: 1, [campo]: p[campo] }];
  expect(
    notaVentaCopiaSyncSchema.safeParse({ ...d, ...calcularTotales(partidas), partidas }).success,
  ).toBe(false);
});
it.each(['subtotal', 'descuento_total', 'impuestos_total', 'total'])(
  'rechaza %s distinto de sus partidas',
  (campo) => {
    expect(notaVentaCopiaSyncSchema.safeParse({ ...copia(), [campo]: '1.00' }).success).toBe(false);
  },
);
it('comprueba cien partidas, IVA incluido y centavos sin modificar la copia', () => {
  const d = copia(),
    p = d.partidas[0]!;
  for (const cantidad of [1, 100, 101]) {
    const partidas = Array.from({ length: cantidad }, (_, orden) => {
      const base = {
        ...p,
        id: crearId(),
        orden,
        precio_incluye_iva: true,
        descuento_pct: '50.0000',
      };
      const { importe, impuesto_monto, total_partida } = calcularPartida(base);
      return { ...base, importe, impuesto_monto, total_partida };
    });
    const e = { ...d, ...calcularTotales(partidas), partidas };
    expect(notaVentaCopiaSyncSchema.safeParse(e).success).toBe(cantidad <= 100);
  }
});
it('exige los vínculos históricos de cada documento de origen', () => {
  const d = copia();
  for (const cambio of [{ pedido_id: crearId() }, { cotizacion_id: crearId() }])
    expect(notaVentaCopiaSyncSchema.safeParse({ ...d, ...cambio }).success).toBe(false);
});
