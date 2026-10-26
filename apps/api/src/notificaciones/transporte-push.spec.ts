import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import webpush from 'web-push';
import { MENSAJE_PUSH, type PushRegistrar } from 'shared';
import { AdaptadoresPush } from './transporte-push.js';
import type { EntornoApi } from '../config/entorno.js';
jest.mock('web-push', () => ({ sendNotification: jest.fn() }));
const mockEnviarNativo = jest.fn<(mensaje: unknown) => Promise<string>>();
jest.mock('firebase-admin/app', () => ({
  initializeApp: () => ({}),
  cert: () => ({}),
  deleteApp: async () => undefined,
}));
jest.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ send: mockEnviarNativo }) }));
const entrada: PushRegistrar = {
  tipo: 'webpush',
  endpoint: 'https://fcm.googleapis.com/sintetico',
  claves: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) },
};
function adaptador(valores: Partial<EntornoApi> = {}) {
  return new AdaptadoresPush(new ConfigService<EntornoApi, true>(valores));
}
describe('transportes de avisos', () => {
  beforeEach(() => {
    jest.mocked(webpush.sendNotification).mockReset();
    mockEnviarNativo.mockReset();
  });
  it('no envía ni inicia FCM cuando faltan credenciales', async () => {
    const a = adaptador();
    expect(a.disponible('webpush')).toBe(false);
    expect(a.disponible('fcm')).toBe(false);
    expect(await a.enviar(entrada)).toBe('desactivada');
    expect(await a.enviar({ tipo: 'fcm', token: 'sintetico' })).toBe('desactivada');
    expect(webpush.sendNotification).not.toHaveBeenCalled();
    expect(mockEnviarNativo).not.toHaveBeenCalled();
  });
  it('Web Push envía solo el payload fijo con vigencia y timeout acotados', async () => {
    jest
      .mocked(webpush.sendNotification)
      .mockResolvedValue({ statusCode: 201, headers: {}, body: '' });
    const a = adaptador({
      VAPID_PUBLIC_KEY: 'publica',
      VAPID_PRIVATE_KEY: 'privada',
      VAPID_SUBJECT: 'mailto:prueba@ejemplo.invalid',
    });
    expect(await a.enviar(entrada)).toBe('enviada');
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      { endpoint: entrada.endpoint, keys: entrada.claves },
      JSON.stringify(MENSAJE_PUSH),
      expect.objectContaining({ TTL: 3600, timeout: 5000, topic: 'nucleo-avisos' }),
    );
  });
  it.each([404, 410])('clasifica suscripción caducada con %i', async (statusCode) => {
    jest
      .mocked(webpush.sendNotification)
      .mockRejectedValue({ statusCode, body: 'Contenido privado sintético' });
    expect(
      await adaptador({
        VAPID_PUBLIC_KEY: 'publica',
        VAPID_PRIVATE_KEY: 'privada',
        VAPID_SUBJECT: 'mailto:prueba@ejemplo.invalid',
      }).enviar(entrada),
    ).toBe('caducada');
  });
  it('distingue rechazo permanente y fallo transitorio sin propagar errores', async () => {
    const a = adaptador({
      VAPID_PUBLIC_KEY: 'publica',
      VAPID_PRIVATE_KEY: 'privada',
      VAPID_SUBJECT: 'mailto:prueba@ejemplo.invalid',
    });
    jest
      .mocked(webpush.sendNotification)
      .mockRejectedValueOnce({ statusCode: 400 })
      .mockRejectedValueOnce({ statusCode: 503 });
    expect(await a.enviar(entrada)).toBe('permanente');
    expect(await a.enviar(entrada)).toBe('reintentar');
  });
  it('FCM configurado usa texto genérico y retira tokens caducados', async () => {
    const a = adaptador({
      FCM_PROJECT_ID: 'sintetico',
      FCM_CLIENT_EMAIL: 'prueba@ejemplo.invalid',
      FCM_PRIVATE_KEY: 'privada',
    });
    mockEnviarNativo
      .mockResolvedValueOnce('mensaje-sintetico')
      .mockRejectedValueOnce({ code: 'messaging/registration-token-not-registered' });
    expect(await a.enviar({ tipo: 'fcm', token: 'token-sintetico' })).toBe('enviada');
    expect(mockEnviarNativo).toHaveBeenCalledWith(
      expect.objectContaining({
        notification: { title: 'Núcleo', body: MENSAJE_PUSH.notification.body },
        data: { ruta: '/notificaciones' },
      }),
    );
    expect(await a.enviar({ tipo: 'fcm', token: 'token-sintetico' })).toBe('caducada');
    await a.onModuleDestroy();
  });
});
