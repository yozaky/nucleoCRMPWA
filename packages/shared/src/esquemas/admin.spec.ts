import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { adminCambiarPlanSchema, adminCambiarPlanRespuestaSchema } from './admin.js';

const id = '0199ab00-0000-7000-8000-000000000001';

describe('contrato admin de cambio de plan', () => {
  it('acepta una petición válida con clave de plan conocida', () => {
    const entrada = { empresa_id: id, plan_clave: 'crece', motivo: 'Ampliación solicitada' };
    expect(adminCambiarPlanSchema.parse(entrada)).toEqual(entrada);
    expect(() => z.toJSONSchema(adminCambiarPlanSchema)).not.toThrow();
  });

  it('rechaza claves de plan desconocidas', () => {
    expect(
      adminCambiarPlanSchema.safeParse({
        empresa_id: id,
        plan_clave: 'premium',
        motivo: 'Prueba',
      }).success,
    ).toBe(false);
  });

  it('rechaza motivo vacío', () => {
    expect(
      adminCambiarPlanSchema.safeParse({
        empresa_id: id,
        plan_clave: 'inicio',
        motivo: '',
      }).success,
    ).toBe(false);
  });

  it('rechaza empresa_id inválido', () => {
    expect(
      adminCambiarPlanSchema.safeParse({
        empresa_id: 'no-es-uuid',
        plan_clave: 'gratis',
        motivo: 'Prueba',
      }).success,
    ).toBe(false);
  });

  it('rechaza campos adicionales (strictObject)', () => {
    expect(
      adminCambiarPlanSchema.safeParse({
        empresa_id: id,
        plan_clave: 'negocio',
        motivo: 'Cambio',
        secreto: 'filtrado',
      }).success,
    ).toBe(false);
  });

  it('acepta los cuatro planes definidos', () => {
    for (const clave of ['gratis', 'inicio', 'negocio', 'crece'] as const) {
      expect(
        adminCambiarPlanSchema.safeParse({
          empresa_id: id,
          plan_clave: clave,
          motivo: `Cambio a ${clave}`,
        }).success,
      ).toBe(true);
    }
  });
});

describe('contrato de respuesta admin de cambio de plan', () => {
  const respuesta = {
    empresa_id: id,
    suscripcion_id: id,
    plan_anterior: 'gratis',
    plan_nuevo: 'crece',
    capacidades: ['crm', 'ventas', 'inventario'],
    limites: { usuarios: 15, clientes: null, productos: null, archivos_mb: 5000 },
    cambiado_en: '2026-10-29T06:00:00.000Z',
  };

  it('acepta una respuesta válida con límites ilimitados', () => {
    expect(adminCambiarPlanRespuestaSchema.parse(respuesta)).toEqual(respuesta);
    expect(() => z.toJSONSchema(adminCambiarPlanRespuestaSchema)).not.toThrow();
  });

  it('rechaza plan_anterior desconocido', () => {
    expect(
      adminCambiarPlanRespuestaSchema.safeParse({ ...respuesta, plan_anterior: 'premium' }).success,
    ).toBe(false);
  });

  it('rechaza capacidades vacías o con claves inválidas', () => {
    expect(
      adminCambiarPlanRespuestaSchema.safeParse({ ...respuesta, capacidades: [''] }).success,
    ).toBe(false);
  });

  it('rechaza límites con valores no enteros', () => {
    expect(
      adminCambiarPlanRespuestaSchema.safeParse({
        ...respuesta,
        limites: { usuarios: 1.5 },
      }).success,
    ).toBe(false);
  });
});
