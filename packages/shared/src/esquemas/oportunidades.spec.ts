import { it, expect } from 'vitest';
import { crearId } from '../formatos.js';
import {
  oportunidadActualizarEntradaSchema,
  oportunidadCrearEntradaSchema,
  oportunidadesConsultaSchema,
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
