import { it, expect } from 'vitest';
import { crearId } from '../formatos.js';
import { etapasActualizarSchema } from './pipeline.js';
it('etapas: no repite identidades ni acepta campos del servidor o tipos nuevos', () => {
  const e = { id: crearId(), version: 1, nombre: 'Etapa', orden: 1, probabilidad: 25 };
  expect(etapasActualizarSchema.parse({ etapas: [e] }).etapas).toEqual([e]);
  for (const etapas of [
    [],
    [e, e],
    [{ ...e, empresa_id: crearId() }],
    [{ ...e, tipo: 'ganada' }],
    [{ ...e, probabilidad: -1 }],
  ])
    expect(etapasActualizarSchema.safeParse({ etapas }).success).toBe(false);
});
