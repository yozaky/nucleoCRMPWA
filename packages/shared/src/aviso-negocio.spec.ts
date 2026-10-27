import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { generarAvisoNegocio, MARCA_BORRADOR_LEGAL } from './aviso-negocio.js';
import {
  avisoNegocioGuardarSchema,
  avisoNegocioConsultaSchema,
  avisoNegocioPublicarSchema,
  configuracionAvisoNegocioSchema,
  publicacionAvisoNegocioSchema,
} from './esquemas/aviso-negocio.js';

const configuracion = {
  responsable: 'Abarrotes sintéticos',
  domicilio: 'Domicilio sintético 123, Puebla',
  area_arco: 'Administración del negocio',
  correo_arco: 'PRIVACIDAD@EJEMPLO.INVALID',
  datos_tratados: ['contacto', 'operaciones'],
  finalidades_principales: ['Atender pedidos y ventas', 'Dar seguimiento a los cobros'],
  finalidades_secundarias: [],
  medios_limitar_uso: 'Escribe al correo del área de datos personales.',
  medio_cambios: 'El aviso actualizado estará disponible en el mostrador.',
};
describe('aviso del negocio', () => {
  it('los contratos de salida se pueden documentar en OpenAPI sin perder validación', () => {
    expect(() => z.toJSONSchema(avisoNegocioConsultaSchema, { io: 'output' })).not.toThrow();
  });
  it('genera dos borradores legibles desde los datos explícitos sin alterar la entrada', () => {
    const original = structuredClone(configuracion);
    const r = generarAvisoNegocio(configuracion);
    expect(r.borrador).toBe(true);
    for (const texto of [r.simplificado, r.integral]) {
      expect(texto.startsWith(MARCA_BORRADOR_LEGAL)).toBe(true);
      expect(texto).toContain('Abarrotes sintéticos');
      expect(texto).toContain('privacidad@ejemplo.invalid');
      expect(texto).toContain('Dar seguimiento a los cobros');
      expect(texto).not.toMatch(/undefined|<[^>]+>/);
    }
    expect(r.integral).toContain('ventas, pagos y saldos');
    expect(r.integral).not.toContain('- datos fiscales');
    expect(configuracion).toEqual(original);
  });
  it('mantiene separadas las finalidades secundarias y no infiere aceptación', () => {
    const r = generarAvisoNegocio({
      ...configuracion,
      finalidades_secundarias: ['Comunicar promociones autorizadas'],
    });
    expect(r.integral).toContain('Comunicar promociones autorizadas');
    expect(r.integral).toContain('no acredita su entrega ni el consentimiento');
    expect(generarAvisoNegocio(configuracion).integral).toContain(
      'No se declaran finalidades secundarias.',
    );
  });
  it('rechaza campos privados, categorías sensibles y configuración incompleta', () => {
    for (const valor of [
      { ...configuracion, empresa_id: 'ajena' },
      { ...configuracion, datos_tratados: ['salud'] },
      { ...configuracion, correo_arco: 'sin correo' },
      { ...configuracion, responsable: ' ' },
      { ...configuracion, finalidades_principales: [] },
    ])
      expect(() => generarAvisoNegocio(valor)).toThrow();
  });
  it('rechaza etiquetas y caracteres de control antes de generar un texto compartible', () => {
    for (const responsable of ['<script>dato</script>', 'Nombre\u0000secreto']) {
      expect(
        configuracionAvisoNegocioSchema.safeParse({ ...configuracion, responsable }).success,
      ).toBe(false);
    }
  });
  it('rechaza duplicados, listas largas y textos que exceden su límite', () => {
    for (const datos of [
      { finalidades_principales: ['Vender', ' vender '] },
      { datos_tratados: ['contacto', 'contacto'] },
      { finalidades_principales: Array.from({ length: 9 }, (_, i) => `Finalidad ${i}`) },
      { domicilio: 'x'.repeat(1001) },
      { medios_limitar_uso: 'x'.repeat(1501) },
    ])
      expect(
        configuracionAvisoNegocioSchema.safeParse({ ...configuracion, ...datos }).success,
      ).toBe(false);
  });
  it('guardar no publica, publicar exige versión y no admite alterar el texto oficial', () => {
    expect(avisoNegocioGuardarSchema.parse({ configuracion }).version).toBeUndefined();
    expect(avisoNegocioPublicarSchema.safeParse({}).success).toBe(false);
    expect(avisoNegocioGuardarSchema.safeParse({ configuracion, publicado: true }).success).toBe(
      false,
    );
    expect(
      avisoNegocioPublicarSchema.safeParse({ version: 1, integral: 'sustitución' }).success,
    ).toBe(false);
  });
  it('la copia pública exige borrador explícito y excluye identidad y configuración privadas', () => {
    const publico = {
      ...generarAvisoNegocio(configuracion),
      id: '019a0000-0000-7000-8000-000000000001',
      version: 1,
      responsable: 'Negocio sintético',
      publicado_en: '2026-10-27T12:00:00Z',
    };
    expect(publicacionAvisoNegocioSchema.safeParse(publico).success).toBe(true);
    expect(publicacionAvisoNegocioSchema.safeParse({ ...publico, borrador: false }).success).toBe(
      false,
    );
    expect(
      publicacionAvisoNegocioSchema.safeParse({ ...publico, empresa_id: publico.id }).success,
    ).toBe(false);
    expect(
      publicacionAvisoNegocioSchema.safeParse({ ...publico, creado_por: publico.id }).success,
    ).toBe(false);
  });
});
