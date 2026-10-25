import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  existenciasConsultaSchema,
  inventarioEntradaSchema,
  inventarioSalidaSchema,
  inventarioAjusteSchema,
  inventarioReversoSchema,
  movimientosConsultaSchema,
  movimientoRespuestaSchema,
  inventarioMovimientoIdSchema,
  movimientoKardexSchema,
  inventarioComandoSchema,
  inventarioComprobarEntradaSchema,
} from './inventario-api.js';
const ubicacion = { almacen_id: crearId(), producto_id: crearId() };
it('entrada y salida reciben cantidad positiva exacta, con motivo y sin campos de sesión', () => {
  const e = { ...ubicacion, cantidad: '0.001', motivo: 'Conteo sintético' };
  expect(inventarioEntradaSchema.parse(e).costo_unitario).toBeNull();
  expect(inventarioSalidaSchema.parse(e).cantidad).toBe('0.001');
  for (const cantidad of ['0', '-1', '0.0001', '100000000000', '1e2'])
    expect(inventarioEntradaSchema.safeParse({ ...e, cantidad }).success).toBe(false);
  for (const extra of [
    { empresa_id: crearId() },
    { creado_por: crearId() },
    { ocurrio_en: '2026-10-25T18:00:00Z' },
    { ref_tipo: 'nota_venta' },
    { revierte_a: crearId() },
  ])
    expect(inventarioEntradaSchema.safeParse({ ...e, ...extra }).success).toBe(false);
  expect(inventarioSalidaSchema.safeParse({ ...e, costo_unitario: '1.00' }).success).toBe(false);
});
it('el ajuste admite conteo cero y negativo y el reverso solo identifica el original', () => {
  for (const cantidad_final of ['0', '-0.001', '99999999999.999'])
    expect(
      inventarioAjusteSchema.parse({ ...ubicacion, cantidad_final, motivo: 'Conteo físico' })
        .cantidad_final,
    ).toBe(cantidad_final);
  expect(
    inventarioReversoSchema.safeParse({ movimiento_id: crearId(), motivo: '  ' }).success,
  ).toBe(false);
  expect(
    inventarioReversoSchema.safeParse({
      movimiento_id: crearId(),
      motivo: 'Corregir captura',
      cantidad: '1',
    }).success,
  ).toBe(false);
});
it('la consulta se acota por almacén, cursor y fechas ISO ordenadas', () => {
  expect(existenciasConsultaSchema.parse({ almacen_id: ubicacion.almacen_id }).limit).toBe(50);
  expect(existenciasConsultaSchema.safeParse({}).success).toBe(false);
  expect(
    movimientosConsultaSchema.safeParse({
      ...ubicacion,
      desde: '2026-10-26T00:00:00Z',
      hasta: '2026-10-25T00:00:00Z',
    }).success,
  ).toBe(false);
  expect(movimientoRespuestaSchema.shape).not.toHaveProperty('clave_idempotencia');
});
it('el detalle exige identificador válido y comparte el acumulado público del kardex', () => {
  expect(inventarioMovimientoIdSchema.parse({ id: crearId() }).id).toBeTruthy();
  expect(inventarioMovimientoIdSchema.safeParse({ id: 'otro' }).success).toBe(false);
  expect(
    inventarioMovimientoIdSchema.safeParse({ id: crearId(), empresa_id: crearId() }).success,
  ).toBe(false);
  expect(movimientoKardexSchema.shape).toHaveProperty('existencia_resultante');
  expect(movimientoKardexSchema.shape).not.toHaveProperty('clave_idempotencia');
  expect(movimientoKardexSchema.shape).not.toHaveProperty('solicitud_hash');
});
it('la intención discrimina comandos estrictos y la comprobación no recibe contexto', () => {
  const entrada = { ...ubicacion, cantidad: '0.001', motivo: 'Entrada sintética' };
  expect(inventarioComandoSchema.parse({ tipo: 'entrada', entrada }).entrada).toHaveProperty(
    'costo_unitario',
    null,
  );
  expect(inventarioComandoSchema.safeParse({ tipo: 'ajuste', entrada }).success).toBe(false);
  expect(
    inventarioComandoSchema.safeParse({
      tipo: 'salida',
      entrada: { ...entrada, costo_unitario: '2.01' },
    }).success,
  ).toBe(false);
  expect(
    inventarioComprobarEntradaSchema.safeParse({
      comando: { tipo: 'entrada', entrada },
      empresa_id: crearId(),
    }).success,
  ).toBe(false);
  expect(
    inventarioComandoSchema.safeParse({ tipo: 'entrada', entrada, clave: crearId() }).success,
  ).toBe(false);
});
