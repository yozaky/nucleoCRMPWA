import { expect, it } from 'vitest';
import { z } from 'zod';
import {
  consentimientoClienteEntradaSchema,
  consentimientoClienteRevocarSchema,
  entregaAvisoEntradaSchema,
  oposicionClienteEntradaSchema,
  privacidadClienteRespuestaSchema,
} from './privacidad-cliente.js';
const id = '019a0000-0000-7000-8000-000000000001';
it('el consentimiento requiere versión, finalidad, medio y aviso sin elegir identidad', () => {
  const d = {
    cliente_version: 1,
    finalidad: 'comunicaciones',
    otorgado: false,
    aviso_version_id: id,
    medio: 'verbal',
  };
  expect(consentimientoClienteEntradaSchema.safeParse(d).success).toBe(true);
  for (const extra of [
    { empresa_id: id },
    { cliente_id: id },
    { usuario_id: id },
    { otorgado_en: '2026-10-27T00:00:00Z' },
  ])
    expect(consentimientoClienteEntradaSchema.safeParse({ ...d, ...extra }).success).toBe(false);
  expect(
    consentimientoClienteEntradaSchema.safeParse({ ...d, finalidad: 'inventada' }).success,
  ).toBe(false);
});
it('registrar entrega no admite otorgar ni revocar consentimiento', () => {
  const d = { version: 1, aviso_version_id: id, medio: 'formulario' };
  expect(entregaAvisoEntradaSchema.safeParse(d).success).toBe(true);
  expect(entregaAvisoEntradaSchema.safeParse({ ...d, otorgado: true }).success).toBe(false);
  expect(entregaAvisoEntradaSchema.safeParse({ ...d, acepta_contacto: true }).success).toBe(false);
});
it('revocar exige las dos versiones y la oposición solo permite retirar contacto', () => {
  expect(
    consentimientoClienteRevocarSchema.safeParse({ cliente_version: 1, version: 1 }).success,
  ).toBe(true);
  expect(consentimientoClienteRevocarSchema.safeParse({ version: 1 }).success).toBe(false);
  expect(oposicionClienteEntradaSchema.safeParse({ version: 1 }).success).toBe(true);
  expect(
    oposicionClienteEntradaSchema.safeParse({ version: 1, acepta_contacto: true }).success,
  ).toBe(false);
});
it('la respuesta privada se puede documentar en OpenAPI', () => {
  expect(() => z.toJSONSchema(privacidadClienteRespuestaSchema, { io: 'output' })).not.toThrow();
});
