import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { pedidoCopiaSyncSchema } from './pedido-sync.js';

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
    folio: 'PED-000001',
    folio_local: null,
    cliente_id: crearId(),
    cliente_nombre: 'Cliente sintético',
    vendedor_id: null,
    cotizacion_id: null,
    direccion_entrega_id: null,
    fecha_pedido: '2026-10-23',
    entrega_estimada: null,
    moneda: 'MXN',
    estado: 'borrador',
    subtotal: '15.02',
    descuento_total: '0.00',
    impuestos_total: '2.40',
    total: '17.42',
    notas: null,
    cancelado_en: null,
    motivo_cancelacion: null,
    nota_venta_id: null,
    partidas: [
      {
        ...meta,
        id: crearId(),
        pedido_id: id,
        cotizacion_partida_id: null,
        cantidad_surtida: '0.000',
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
it.each([
  { estado: 'borrador', cantidad_surtida: '0.000' },
  { estado: 'confirmado', cantidad_surtida: '0' },
  { estado: 'parcial', cantidad_surtida: '0.125' },
  { estado: 'surtido', cantidad_surtida: '1.500' },
  {
    estado: 'cancelado',
    cantidad_surtida: '0.000',
    cancelado_en: '2026-10-23T13:00:00Z',
    motivo_cancelacion: 'Cancelación sintética',
  },
])(
  'conserva precios históricos, folio y surtidos en $estado',
  ({ cantidad_surtida, ...campos }) => {
    const entrada = copia(),
      documento = {
        ...entrada,
        ...campos,
        partidas: entrada.partidas.map((p) => ({ ...p, cantidad_surtida })),
      };
    expect(pedidoCopiaSyncSchema.parse(documento)).toEqual(documento);
  },
);
it('conserva vínculos de conversión sin requerir descargar los documentos de origen', () => {
  const entrada = copia(),
    documento = {
      ...entrada,
      estado: 'confirmado',
      cotizacion_id: crearId(),
      nota_venta_id: crearId(),
      direccion_entrega_id: crearId(),
      partidas: entrada.partidas.map((p) => ({
        ...p,
        cotizacion_partida_id: crearId(),
        producto_id: crearId(),
        impuesto_id: crearId(),
        // La marca de descarga agrega cambios de partidas sin igualar sus versiones.
        version: 4,
        actualizado_en: '2026-10-23T13:00:00Z',
      })),
    };
  expect(pedidoCopiaSyncSchema.parse(documento)).toEqual(documento);
});
it.each([
  { empresa_id: crearId() },
  { pedido_id: crearId() },
  { eliminado_en: '2026-10-23T13:00:00Z' },
  { cotizacion_partida_id: crearId() },
])('rechaza partidas ajenas, retiradas o con un origen sin cabecera: %o', (campos) => {
  const entrada = copia();
  expect(
    pedidoCopiaSyncSchema.safeParse({
      ...entrada,
      partidas: entrada.partidas.map((p) => ({ ...p, ...campos })),
    }).success,
  ).toBe(false);
});
it.each(['id', 'orden'])('rechaza una partida con %s duplicado', (campo) => {
  const entrada = copia(),
    p = entrada.partidas[0]!,
    otra = { ...p, id: crearId(), orden: 1, [campo]: p[campo as 'id' | 'orden'] },
    partidas = [p, otra];
  expect(
    pedidoCopiaSyncSchema.safeParse({ ...entrada, ...calcularTotales(partidas), partidas }).success,
  ).toBe(false);
});
it.each(['subtotal', 'descuento_total', 'impuestos_total', 'total'])(
  'rechaza %s distinto de las partidas',
  (campo) => {
    const resultado = pedidoCopiaSyncSchema.safeParse({ ...copia(), [campo]: '1.00' });
    expect(resultado.success).toBe(false);
    if (!resultado.success)
      expect(resultado.error.issues).toContainEqual(expect.objectContaining({ path: [campo] }));
  },
);
it.each(['importe', 'impuesto_monto', 'total_partida'])(
  'rechaza %s de partida incoherente aunque los totales de cabecera sean correctos',
  (campo) => {
    const entrada = copia();
    expect(
      pedidoCopiaSyncSchema.safeParse({
        ...entrada,
        partidas: entrada.partidas.map((p) => ({ ...p, [campo]: '1.00' })),
      }).success,
    ).toBe(false);
  },
);
it('admite una mezcla de partidas surtidas y pendientes como pedido parcial', () => {
  const entrada = copia(),
    p = entrada.partidas[0]!,
    partidas = [
      { ...p, cantidad_surtida: p.cantidad },
      { ...p, id: crearId(), orden: 1 },
    ];
  const documento = { ...entrada, estado: 'parcial', ...calcularTotales(partidas), partidas };
  expect(pedidoCopiaSyncSchema.parse(documento)).toEqual(documento);
});
it.each([
  { estado: 'parcial', cantidad_surtida: '0.000' },
  { estado: 'parcial', cantidad_surtida: '1.500' },
  { estado: 'surtido', cantidad_surtida: '1.499' },
  { estado: 'borrador', cantidad_surtida: '0.001' },
  { estado: 'confirmado', cantidad_surtida: '0.001' },
  { estado: 'cancelado', cantidad_surtida: '0.001' },
  { estado: 'parcial', cantidad_surtida: '1.501' },
  { estado: 'parcial', cantidad_surtida: '-0.001' },
  { estado: 'parcial', cantidad_surtida: '0.0001' },
  { estado: 'parcial', cantidad_surtida: 'cantidad inválida' },
  { estado: 'parcial', cantidad_surtida: 0.125 },
])('rechaza estado y surtido incompatibles o fuera de rango: %o', (campos) => {
  const entrada = copia();
  const resultado = pedidoCopiaSyncSchema.safeParse({
    ...entrada,
    estado: campos.estado,
    ...(campos.estado === 'cancelado'
      ? { cancelado_en: '2026-10-23T13:00:00Z', motivo_cancelacion: 'Motivo sintético' }
      : {}),
    partidas: entrada.partidas.map((p) => ({ ...p, cantidad_surtida: campos.cantidad_surtida })),
  });
  expect(resultado.success).toBe(false);
});
it.each([
  { estado: 'cancelado' },
  { estado: 'cancelado', cancelado_en: '2026-10-23T13:00:00Z' },
  { estado: 'cancelado', motivo_cancelacion: 'Motivo sintético' },
  { estado: 'cancelado', cancelado_en: '2026-10-23T13:00:00Z', motivo_cancelacion: ' ' },
  {
    estado: 'cancelado',
    cancelado_en: '2026-10-23T13:00:00Z',
    motivo_cancelacion: 'a'.repeat(1001),
  },
  { motivo_cancelacion: 'Motivo sintético' },
  { cancelado_en: '2026-10-23T13:00:00Z' },
])('rechaza datos de cancelación que no corresponden al estado: %o', (campos) => {
  expect(pedidoCopiaSyncSchema.safeParse({ ...copia(), ...campos }).success).toBe(false);
});
it.each([
  { eliminado_en: '2026-10-23T13:00:00Z' },
  { cliente_correo: 'sintetico@ejemplo.invalid' },
  { cliente_telefono: '+525500000001' },
  { cliente_rfc: 'XAXX010101000' },
  { usuario_correo: 'sintetico@ejemplo.invalid' },
  { nota_venta_id: 'id-invalido' },
  { nota_venta_id: undefined },
  { partidas: undefined },
  { partidas: [] },
  { fecha_pedido: '0000-10-23' },
  { entrega_estimada: '0000-10-23' },
  { entrega_estimada: '2026-10-22' },
])('rechaza copias retiradas, incompletas o con datos personales adicionales: %o', (campos) => {
  expect(pedidoCopiaSyncSchema.safeParse({ ...copia(), ...campos }).success).toBe(false);
});
it('excluye costos y otros datos ajenos al contrato de partida', () => {
  const entrada = copia();
  expect(
    pedidoCopiaSyncSchema.safeParse({
      ...entrada,
      partidas: entrada.partidas.map((p) => ({ ...p, costo_unitario: '1.00' })),
    }).success,
  ).toBe(false);
});
it('una copia contiene como máximo cien partidas y siempre está completa', () => {
  const entrada = copia(),
    p = entrada.partidas[0]!;
  for (const cantidad of [100, 101]) {
    const partidas = Array.from({ length: cantidad }, (_, orden) => ({
      ...p,
      orden,
      id: crearId(),
    }));
    expect(
      pedidoCopiaSyncSchema.safeParse({ ...entrada, ...calcularTotales(partidas), partidas })
        .success,
    ).toBe(cantidad === 100);
  }
});
it('valida precios con IVA incluido, descuento y tasa cero sin redondear la copia', () => {
  const entrada = copia(),
    p = entrada.partidas[0]!;
  const partidas = [
    { ...p, precio_incluye_iva: true },
    { ...p, id: crearId(), orden: 1, descuento_pct: '50.0000', tasa_impuesto: '0.0800' },
    { ...p, id: crearId(), orden: 2, tasa_impuesto: '0.0000', exento: true },
  ].map((p) => {
    const { importe, impuesto_monto, total_partida } = calcularPartida(p);
    return { ...p, importe, impuesto_monto, total_partida };
  });
  const documento = { ...entrada, ...calcularTotales(partidas), partidas };
  expect(pedidoCopiaSyncSchema.parse(documento)).toEqual(documento);
});
it('convierte desbordamiento individual o agregado en validación controlada', () => {
  const entrada = copia(),
    p = entrada.partidas[0]!;
  for (const partidas of [
    [{ ...p, cantidad: '99999999999.999', precio_unitario: '999999999999.99' }],
    [
      {
        ...p,
        cantidad: '1.000',
        precio_unitario: '600000000000.00',
        tasa_impuesto: '0.0000',
        importe: '600000000000.00',
        impuesto_monto: '0.00',
        total_partida: '600000000000.00',
      },
      {
        ...p,
        id: crearId(),
        orden: 1,
        cantidad: '1.000',
        precio_unitario: '600000000000.00',
        tasa_impuesto: '0.0000',
        importe: '600000000000.00',
        impuesto_monto: '0.00',
        total_partida: '600000000000.00',
      },
    ],
  ]) {
    const resultado = pedidoCopiaSyncSchema.safeParse({ ...entrada, partidas });
    expect(resultado.success).toBe(false);
    if (!resultado.success)
      expect(resultado.error.issues).toContainEqual(
        expect.objectContaining({
          path: ['partidas'],
          message: 'Las cantidades o los importes de la copia exceden el rango permitido.',
        }),
      );
  }
});
