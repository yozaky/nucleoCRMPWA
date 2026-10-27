import { it, expect } from 'vitest';
import { z } from 'zod';
import { accesoDatosEntradaSchema, accesoDatosRespuestaSchema } from './acceso-datos.js';
const id = '019c0e63-0000-7000-8000-000000000001';
it('exige solicitud propia, periodo coherente y no admite identidad impuesta', () => {
  expect(accesoDatosEntradaSchema.safeParse({ solicitud_id: id }).success).toBe(true);
  for (const v of [
    {},
    { solicitud_id: id, empresa_id: id },
    { solicitud_id: id, fecha_desde: '2026-10-02', fecha_hasta: '2026-10-01' },
  ])
    expect(accesoDatosEntradaSchema.safeParse(v).success).toBe(false);
});
it('describe la proyección mínima de salida sin transformaciones', () => {
  const j = z.toJSONSchema(accesoDatosRespuestaSchema, { io: 'output' });
  expect(j.properties).not.toHaveProperty('password_hash');
  expect(j.properties).not.toHaveProperty('archivos');
});
