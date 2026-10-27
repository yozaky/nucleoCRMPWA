import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  arcoCrearSchema,
  arcoDetalleSchema,
  arcoListaSchema,
  arcoSeguimientoSchema,
} from './arco.js';
const id = '019c0e63-0000-7000-8000-000000000001';
describe('contratos privados ARCO', () => {
  const entrada = {
    id,
    cliente_id: id,
    usuario_id: null,
    derecho: 'acceso',
    solicitante: 'Persona sintética',
    contacto: 'Por correo',
    descripcion: 'Solicita acceso',
  };
  it('requiere exactamente un titular y rechaza campos del servidor', () => {
    expect(arcoCrearSchema.safeParse(entrada).success).toBe(true);
    for (const extras of [
      { usuario_id: id },
      { cliente_id: null },
      { empresa_id: id },
      { estado: 'atendida' },
      { descripcion: ' ' },
    ])
      expect(arcoCrearSchema.safeParse({ ...entrada, ...extras }).success).toBe(false);
  });
  it('exige confirmación de identidad, motivo y resolución explícitos', () => {
    expect(
      arcoSeguimientoSchema.safeParse({
        version: 1,
        accion: 'verificar_identidad',
        confirmada: true,
        motivo: 'Revisión presencial',
      }).success,
    ).toBe(true);
    for (const e of [
      { version: 1, accion: 'atender' },
      { version: 1, accion: 'ampliar', motivo: ' ' },
      { version: 1, accion: 'verificar_identidad', confirmada: false, motivo: 'Revisión' },
    ])
      expect(arcoSeguimientoSchema.safeParse(e).success).toBe(false);
  });
  it('mantiene salidas representables en OpenAPI', () => {
    expect(() => z.toJSONSchema(arcoDetalleSchema, { io: 'output' })).not.toThrow();
    expect(() => z.toJSONSchema(arcoListaSchema, { io: 'output' })).not.toThrow();
  });
});
