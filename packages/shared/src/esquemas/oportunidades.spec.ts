import { it, expect } from 'vitest';
import { crearId } from '../formatos.js';
import {
  oportunidadActualizarEntradaSchema,
  oportunidadCrearEntradaSchema,
  oportunidadesConsultaSchema,
  oportunidadMoverSchema,
  oportunidadSyncActualizarSchema,
  oportunidadSyncMoverSchema,
} from './oportunidades.js';
it('oportunidades: entradas estrictas, dinero como texto y cambios con versión', () => {
  const e = { cliente_id: crearId(), etapa_id: crearId(), titulo: 'Venta', monto_estimado: '0.01' };
  expect(oportunidadCrearEntradaSchema.parse(e)).toEqual(e);
  for (const m of [0.01, '-1', '0.001'])
    expect(oportunidadCrearEntradaSchema.safeParse({ ...e, monto_estimado: m }).success).toBe(
      false,
    );
  for (const x of [
    { version: 1 },
    { version: 1, cliente_id: e.cliente_id },
    { version: 1, etapa_id: e.etapa_id },
    { version: 1, cerrada_en: null },
    { version: 0, titulo: 'Nueva' },
  ])
    expect(oportunidadActualizarEntradaSchema.safeParse(x).success).toBe(false);
  expect(oportunidadesConsultaSchema.parse({})).toEqual({ limit: 50 });
});
it('sync: editar campos y mover etapas son comandos separados', () => {
  expect(oportunidadSyncActualizarSchema.parse({ titulo: 'Nueva' })).toEqual({ titulo: 'Nueva' });
  for (const e of [
    {},
    { etapa_id: crearId() },
    { cliente_id: crearId() },
    { version: 1, titulo: 'No' },
  ])
    expect(oportunidadSyncActualizarSchema.safeParse(e).success).toBe(false);
  expect(
    oportunidadSyncMoverSchema.safeParse({
      etapa_id: crearId(),
      motivo_perdida: 'Cambio de prioridad',
    }).success,
  ).toBe(true);
});
it('mover exige etapa, versión y un motivo no vacío cuando se proporciona', () => {
  const e = { version: 1, etapa_id: crearId() };
  expect(oportunidadMoverSchema.parse(e)).toEqual(e);
  for (const x of [
    { ...e, version: 0 },
    { ...e, motivo_perdida: '  ' },
    { ...e, empresa_id: crearId() },
  ])
    expect(oportunidadMoverSchema.safeParse(x).success).toBe(false);
});
