import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import webpush from 'web-push';
import { MENSAJE_PUSH, type PushRegistrar } from 'shared';
import type { EntornoApi } from '../config/entorno.js';
type AppSdk = typeof import('firebase-admin/app');
type MessagingSdk = typeof import('firebase-admin/messaging');
export type ResultadoPush = 'enviada' | 'caducada' | 'reintentar' | 'permanente' | 'desactivada';
export abstract class TransportePush {
  abstract disponible(tipo: 'webpush' | 'fcm'): boolean;
  abstract enviar(e: PushRegistrar): Promise<ResultadoPush>;
}
/** No propaga cuerpos, endpoints, credenciales o errores originales del proveedor. */
@Injectable()
export class AdaptadoresPush extends TransportePush implements OnModuleDestroy {
  private firebase: Promise<import('firebase-admin/app').App> | undefined;
  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {
    super();
  }
  disponible(tipo: 'webpush' | 'fcm') {
    return tipo === 'webpush'
      ? !!(
          this.entorno.get('VAPID_PUBLIC_KEY') &&
          this.entorno.get('VAPID_PRIVATE_KEY') &&
          this.entorno.get('VAPID_SUBJECT')
        )
      : !!(
          this.entorno.get('FCM_PROJECT_ID') &&
          this.entorno.get('FCM_CLIENT_EMAIL') &&
          this.entorno.get('FCM_PRIVATE_KEY')
        );
  }
  clavePublica() {
    return this.disponible('webpush') ? this.entorno.get('VAPID_PUBLIC_KEY') : null;
  }
  async enviar(e: PushRegistrar): Promise<ResultadoPush> {
    if (!this.disponible(e.tipo)) return 'desactivada';
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      const envio = e.tipo === 'webpush' ? this.web(e) : this.fcm(e);
      await Promise.race([
        envio,
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => rechazar(new Error('Tiempo agotado.')), 8000);
          temporizador.unref();
        }),
      ]);
      return 'enviada';
    } catch (error: unknown) {
      if (error && typeof error === 'object') {
        if ('statusCode' in error) {
          if (error.statusCode === 404 || error.statusCode === 410) return 'caducada';
          if (error.statusCode === 400 || error.statusCode === 413) return 'permanente';
        }
        if (
          'code' in error &&
          [
            'messaging/registration-token-not-registered',
            'messaging/invalid-registration-token',
          ].includes(String(error.code))
        )
          return 'caducada';
      }
      return 'reintentar';
    } finally {
      if (temporizador) clearTimeout(temporizador);
    }
  }
  private web(e: Extract<PushRegistrar, { tipo: 'webpush' }>) {
    return webpush.sendNotification(
      { endpoint: e.endpoint, keys: e.claves },
      JSON.stringify(MENSAJE_PUSH),
      {
        vapidDetails: {
          subject: this.entorno.get('VAPID_SUBJECT')!,
          publicKey: this.entorno.get('VAPID_PUBLIC_KEY')!,
          privateKey: this.entorno.get('VAPID_PRIVATE_KEY')!,
        },
        timeout: 5000,
        TTL: 3600,
        urgency: 'normal',
        topic: 'nucleo-avisos',
      },
    );
  }
  private async fcm(e: Extract<PushRegistrar, { tipo: 'fcm' }>) {
    // El SDK CommonJS se carga solo al enviar y permite sustituirlo sin red en Jest.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sdk: AppSdk = require('firebase-admin/app');
    const app = await (this.firebase ??= Promise.resolve()
      .then(() =>
        sdk.initializeApp(
          {
            projectId: this.entorno.get('FCM_PROJECT_ID'),
            credential: sdk.cert({
              projectId: this.entorno.get('FCM_PROJECT_ID'),
              clientEmail: this.entorno.get('FCM_CLIENT_EMAIL'),
              privateKey: this.entorno.get('FCM_PRIVATE_KEY')!.replaceAll('\\n', '\n'),
            }),
          },
          'nucleo-push',
        ),
      )
      .catch(() => {
        this.firebase = undefined;
        throw new Error('No se pudo iniciar el envío nativo.');
      }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Carga diferida del SDK CommonJS.
    const mensajes: MessagingSdk = require('firebase-admin/messaging');
    return mensajes.getMessaging(app).send({
      token: e.token,
      notification: {
        title: MENSAJE_PUSH.notification.title,
        body: MENSAJE_PUSH.notification.body,
      },
      data: { ruta: '/notificaciones' },
      android: {
        ttl: 3600000,
        collapseKey: 'nucleo-avisos',
        notification: { tag: 'nucleo-avisos' },
      },
    });
  }
  async onModuleDestroy() {
    const app = await this.firebase?.catch(() => undefined);
    if (app) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- El SDK ya se cargó al enviar.
      const sdk: AppSdk = require('firebase-admin/app');
      await sdk.deleteApp(app);
    }
  }
}
