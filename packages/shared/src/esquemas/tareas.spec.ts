import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  tareaCrearEntradaSchema,
  tareaActualizarEntradaSchema,
  tareasConsultaSchema,
} from './tareas.js';
it('tareas: campos internos y referencias inmutables se rechazan', () => {
  expect(tareaCrearEntradaSchema.parse({ titulo: 'Llamar', prioridad: 'media' })).toEqual({
    titulo: 'Llamar',
    prioridad: 'media',
  });
  for (const k of ['empresa_id', 'creado_por', 'origen_tipo', 'completada_en', 'estado'])
    expect(
      tareaCrearEntradaSchema.safeParse({ titulo: 'Llamar', prioridad: 'media', [k]: 'inventado' })
        .success,
    ).toBe(false);
  for (const e of [
    { version: 1 },
    { version: 1, cliente_id: crearId() },
    { version: 1, oportunidad_id: crearId() },
  ])
    expect(tareaActualizarEntradaSchema.safeParse(e).success).toBe(false);
  expect(tareaActualizarEntradaSchema.parse({ version: 1, recordar_en: null })).toEqual({
    version: 1,
    recordar_en: null,
  });
});
it('tareas: mías false no se interpreta como true y filtros tienen lista cerrada', () => {
  expect(tareasConsultaSchema.parse({ mias: 'false' })).toEqual({ limit: 50, mias: false });
  expect(tareasConsultaSchema.parse({ mias: 'true', vence: 'hoy' })).toEqual({
    limit: 50,
    mias: true,
    vence: 'hoy',
  });
  for (const e of [{ mias: '1' }, { vence: 'manana' }, { limit: '51' }, { asignada_a: crearId() }])
    expect(tareasConsultaSchema.safeParse(e).success).toBe(false);
});
