import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { empresaSuscripcionRespuestaSchema } from './planes.js';

const id = '0199ab00-0000-7000-8000-000000000001';
const limite = { maximo: 30, usado: '0' };
const respuesta = {
  suscripcion: {
    id,
    empresa_id: id,
    estado: 'activa',
    periodicidad: 'mensual',
    inicio_en: '2026-10-16T18:00:00Z',
    periodo_actual_fin: null,
    gracia_hasta: null,
    cancelar_al_final: false,
  },
  estado_efectivo: 'activa',
  modo: 'escritura',
  plan: {
    id,
    clave: 'gratis',
    nombre: 'Gratis',
    precio_mensual_mxn: '0.00',
    precio_anual_mxn: '0.00',
  },
  capacidades: ['crm'],
  limites: {
    usuarios: { maximo: 1, usado: '1' },
    clientes: limite,
    productos: limite,
    archivos_mb: { maximo: null, usado: '0.000001' },
  },
};

describe('respuesta de suscripción y derechos vigentes', () => {
  it('admite uso exacto en MB e ilimitado sin transformaciones de captura', () => {
    expect(empresaSuscripcionRespuestaSchema.parse(respuesta)).toEqual(respuesta);
    expect(() => z.toJSONSchema(empresaSuscripcionRespuestaSchema)).not.toThrow();
  });

  it.each(['-1', '1e3', 'NaN', '0.0000001', '01'])('rechaza uso no canónico: %s', (usado) => {
    expect(
      empresaSuscripcionRespuestaSchema.safeParse({
        ...respuesta,
        limites: { ...respuesta.limites, clientes: { ...limite, usado } },
      }).success,
    ).toBe(false);
  });

  it('excluye referencias del proveedor, motivos internos y derechos desconocidos', () => {
    expect(
      empresaSuscripcionRespuestaSchema.safeParse({ ...respuesta, referencia_externa: 'interna' })
        .success,
    ).toBe(false);
    expect(
      empresaSuscripcionRespuestaSchema.safeParse({ ...respuesta, capacidades: ['desconocida'] })
        .success,
    ).toBe(false);
    expect(
      empresaSuscripcionRespuestaSchema.safeParse({
        ...respuesta,
        limites: { ...respuesta.limites, clientes: { maximo: -1, usado: '0' } },
      }).success,
    ).toBe(false);
  });
});
