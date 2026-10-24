import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  pagoRegistrarEntradaSchema,
  pagoRespuestaSchema,
  pagoDetalleSchema,
  pagosConsultaSchema,
} from './pagos.js';
import {
  estadoCuentaRespuestaSchema,
  estadoCuentaConsultaSchema,
  cobranzaVencidasSchema,
  importeAgregadoSchema,
  clienteCobranzaSchema,
} from './cobranza.js';
const id = crearId(),
  empresa = crearId(),
  cliente = crearId(),
  membresia = crearId(),
  nota = crearId();
const fecha = '2026-10-24T12:00:00.000Z';
it('estado de cuenta rechaza filtros heredados que no forman parte de su contrato', () => {
  expect(estadoCuentaConsultaSchema.safeParse({ q: 'ignorado' }).success).toBe(false);
  expect(estadoCuentaConsultaSchema.safeParse({ cursor: crearId() }).success).toBe(false);
  expect(estadoCuentaConsultaSchema.parse({ limit: '50', cursor_notas: crearId() }).limit).toBe(50);
});
const base = {
  id,
  empresa_id: empresa,
  creado_en: fecha,
  actualizado_en: fecha,
  creado_por: membresia,
  actualizado_por: membresia,
  version: 1,
  eliminado_en: null,
};
const entrada = {
  cliente_id: cliente,
  metodo_clave: 'efectivo',
  fecha_pago: '2026-10-24',
  monto: '100.00',
  aplicaciones: [{ nota_venta_id: nota, monto_aplicado: '60.00' }],
};
const pago = {
  ...base,
  folio_recibo: 'REC-000001',
  cliente_id: cliente,
  cliente_nombre: 'Cliente sintético',
  metodo_clave: 'efectivo',
  fecha_pago: '2026-10-24',
  monto: '100.00',
  monto_aplicado: '60.00',
  sin_aplicar: '40.00',
  referencia: null,
  comprobante_archivo_id: null,
  estado: 'aplicado',
  registrado_por: membresia,
  cancelado_en: null,
  motivo_cancelacion: null,
};
const aplicacion = {
  id: crearId(),
  empresa_id: empresa,
  pago_id: id,
  nota_venta_id: nota,
  monto_aplicado: '60.00',
  nota_folio: 'NV-000001',
  creado_en: fecha,
  actualizado_en: fecha,
  creado_por: membresia,
  actualizado_por: membresia,
  version: 1,
};
it('normaliza opcionales sin inventar identidad ni importes calculados', () => {
  expect(pagoRegistrarEntradaSchema.parse(entrada)).toEqual({
    ...entrada,
    referencia: null,
    comprobante_archivo_id: null,
  });
  expect(
    pagoRegistrarEntradaSchema.parse({ ...entrada, referencia: '  Transferencia sintética  ' })
      .referencia,
  ).toBe('Transferencia sintética');
  expect(pagoRegistrarEntradaSchema.parse({ ...entrada, aplicaciones: [] }).aplicaciones).toEqual(
    [],
  );
});
it.each([
  'id',
  'empresa_id',
  'registrado_por',
  'creado_por',
  'monto_aplicado',
  'estado',
  'saldo',
  'clave_idempotencia',
  'moneda',
])('rechaza la columna de servidor %s al registrar', (campo) => {
  expect(pagoRegistrarEntradaSchema.safeParse({ ...entrada, [campo]: id }).success).toBe(false);
});
it('rechaza exceso de aplicaciones, duplicados, suma superior al pago y fechas inválidas', () => {
  for (const cambio of [
    { monto: '59.99' },
    { aplicaciones: [...entrada.aplicaciones, ...entrada.aplicaciones] },
    {
      aplicaciones: Array.from({ length: 101 }, () => ({
        nota_venta_id: crearId(),
        monto_aplicado: '0.01',
      })),
    },
    { referencia: 'a'.repeat(501) },
    { fecha_pago: '0000-01-01' },
    { fecha_pago: '2026-02-30' },
  ])
    expect(pagoRegistrarEntradaSchema.safeParse({ ...entrada, ...cambio }).success).toBe(false);
  expect(
    pagoRegistrarEntradaSchema.safeParse({
      ...entrada,
      aplicaciones: [{ ...entrada.aplicaciones[0], empresa_id: empresa }],
    }).success,
  ).toBe(false);
});
it('la respuesta pública y el detalle excluyen claves internas y correlacionan aplicaciones', () => {
  expect(pagoRespuestaSchema.parse(pago)).toEqual(pago);
  expect(pagoDetalleSchema.parse({ pago, aplicaciones: [aplicacion] }).aplicaciones).toHaveLength(
    1,
  );
  expect(
    pagoRespuestaSchema.safeParse({ ...pago, clave_idempotencia: 'clave-interna' }).success,
  ).toBe(false);
  for (const cambio of [
    { empresa_id: crearId() },
    { pago_id: crearId() },
    { monto_aplicado: '59.99' },
  ])
    expect(
      pagoDetalleSchema.safeParse({ pago, aplicaciones: [{ ...aplicacion, ...cambio }] }).success,
    ).toBe(false);
});
it('el pago cancelado conserva sus aplicaciones históricas y retira importes vigentes', () => {
  const cancelado = {
    ...pago,
    estado: 'cancelado',
    monto_aplicado: '0.00',
    sin_aplicar: '0.00',
    cancelado_en: fecha,
    motivo_cancelacion: 'Se duplicó la captura manual.',
  };
  expect(pagoDetalleSchema.parse({ pago: cancelado, aplicaciones: [aplicacion] }).pago.estado).toBe(
    'cancelado',
  );
  for (const cambio of [
    { monto_aplicado: '60.00' },
    { sin_aplicar: '40.00' },
    { cancelado_en: null },
    { motivo_cancelacion: null },
  ])
    expect(pagoRespuestaSchema.safeParse({ ...cancelado, ...cambio }).success).toBe(false);
});
it('las consultas limitan cursor, tamaño y rango de fechas sin aceptar empresa', () => {
  expect(
    pagosConsultaSchema.parse({
      limit: '50',
      q: ' REC- ',
      fecha_desde: '2026-10-01',
      fecha_hasta: '2026-10-24',
    }),
  ).toMatchObject({ limit: 50, q: 'REC-' });
  for (const q of [
    { limit: '51' },
    { cursor: 'otro' },
    { empresa_id: empresa },
    { fecha_desde: '2026-10-25', fecha_hasta: '2026-10-24' },
  ])
    expect(pagosConsultaSchema.safeParse(q).success).toBe(false);
  expect(estadoCuentaConsultaSchema.parse({ cursor_notas: nota })).toMatchObject({
    limit: 50,
    cursor_notas: nota,
  });
});
it('la cuenta conserva saldo a favor y datos operativos mínimos con importes coherentes', () => {
  const cuenta = {
    cliente: { id: cliente, nombre: 'Cliente sintético', telefono: null, saldo: '-40.00' },
    fecha_corte: '2026-10-24',
    zona_horaria: 'America/Mexico_City',
    periodo: { fecha_desde: null, fecha_hasta: null },
    saldo_actual: '-40.00',
    saldo_notas: '0.00',
    saldo_a_favor: '40.00',
    notas: [],
    pagos: [pago],
    siguiente_notas: null,
    siguiente_pagos: null,
  };
  expect(estadoCuentaRespuestaSchema.parse(cuenta).saldo_actual).toBe('-40.00');
  expect(estadoCuentaRespuestaSchema.safeParse({ ...cuenta, saldo_actual: '0.00' }).success).toBe(
    false,
  );
  expect(
    clienteCobranzaSchema.safeParse({ ...cuenta.cliente, notas_internas: 'Privado sintético' })
      .success,
  ).toBe(false);
  expect(importeAgregadoSchema.parse('1000000000000.01')).toBe('1000000000000.01');
});
it('las vencidas exigen deuda positiva y sin costos, incluso después de abonos', () => {
  const n = {
    id: nota,
    folio: 'NV-000001',
    fecha_emision: '2026-10-01',
    fecha_vencimiento: '2026-10-20',
    total: '100.00',
    total_pagado: '60.00',
    saldo: '40.00',
    estatus_cobro: 'vencida',
    cliente_id: cliente,
    cliente_nombre: 'Cliente sintético',
    dias_vencidos: 4,
  };
  const respuesta = {
    fecha_corte: '2026-10-24',
    zona_horaria: 'America/Mexico_City',
    datos: [n],
    siguiente_cursor: null,
  };
  expect(cobranzaVencidasSchema.parse(respuesta).datos).toHaveLength(1);
  for (const cambio of [
    { costo: '1.00' },
    { saldo: '0.00' },
    { dias_vencidos: 0 },
    { estatus_cobro: 'pagada' },
  ])
    expect(
      cobranzaVencidasSchema.safeParse({ ...respuesta, datos: [{ ...n, ...cambio }] }).success,
    ).toBe(false);
});
