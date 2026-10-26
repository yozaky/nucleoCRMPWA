import { describe, expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import {
  avisoBandejaSchema,
  avisosConsultaSchema,
  avisoLeerSchema,
  endpointWebpushSchema,
  pushRegistrarSchema,
  pushConfiguracionSchema,
  TEXTOS_AVISO,
  MENSAJE_PUSH,
} from './notificaciones.js';
describe('avisos personales genéricos', () => {
  it('admite los cuatro tipos sin contenido de negocio', () => {
    for (const tipo of ['cobro', 'tarea', 'limite_plan', 'sistema'] as const)
      expect(
        avisoBandejaSchema.safeParse({
          id: crearId(),
          version: 1,
          tipo,
          creado_en: '2026-10-26T12:00:00Z',
          leida_en: null,
          ...TEXTOS_AVISO[tipo],
        }).success,
      ).toBe(true);
  });
  it('rechaza contenido personalizado y claves privadas', () => {
    const a = {
      id: crearId(),
      version: 1,
      tipo: 'cobro',
      creado_en: '2026-10-26T12:00:00Z',
      leida_en: null,
      ...TEXTOS_AVISO.cobro,
    };
    for (const cambio of [
      { cuerpo: 'Cliente sintético debe 100.00' },
      { ref_id: crearId() },
      { usuario_id: crearId() },
      { destino: 'https://ejemplo.mx' },
    ])
      expect(avisoBandejaSchema.safeParse({ ...a, ...cambio }).success).toBe(false);
    expect(JSON.stringify(MENSAJE_PUSH)).not.toContain('empresa_id');
  });
  it('exige versión y filtra solo por estado y cursor', () => {
    expect(avisosConsultaSchema.parse({}).limit).toBe(50);
    expect(avisoLeerSchema.safeParse({ version: 0 }).success).toBe(false);
    for (const q of [
      { usuario_id: crearId() },
      { empresa_id: crearId() },
      { estado: 'leidas' },
      { limit: '51' },
    ])
      expect(avisosConsultaSchema.safeParse(q).success).toBe(false);
  });
  it.each([
    'https://fcm.googleapis.com/fcm/send/sintetico',
    'https://updates.push.services.mozilla.com/wpush/v2/sintetico',
    'https://web.push.apple.com/QSintetico',
  ])('admite proveedor %s', (e) => expect(endpointWebpushSchema.safeParse(e).success).toBe(true));
  it.each([
    'http://fcm.googleapis.com/ruta',
    'https://127.0.0.1/privado',
    'https://fcm.googleapis.com.ejemplo.mx/token',
    'https://usuario@fcm.googleapis.com/token',
    'https://fcm.googleapis.com:444/token',
    'https://fcm.googleapis.com/token#fragmento',
  ])('rechaza destino arbitrario %s', (e) =>
    expect(endpointWebpushSchema.safeParse(e).success).toBe(false),
  );
  it('separa claves web, token nativo y configuración pública', () => {
    expect(
      pushRegistrarSchema.safeParse({
        tipo: 'webpush',
        endpoint: 'https://fcm.googleapis.com/sintetico',
        claves: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) },
      }).success,
    ).toBe(true);
    expect(
      pushRegistrarSchema.safeParse({ tipo: 'fcm', token: 'sintetico'.repeat(4) }).success,
    ).toBe(true);
    expect(pushRegistrarSchema.safeParse({ tipo: 'fcm', token: 'corto' }).success).toBe(false);
    expect(
      pushConfiguracionSchema.safeParse({
        webpush_disponible: true,
        clave_publica: null,
        fcm_disponible: false,
      }).success,
    ).toBe(false);
  });
});
