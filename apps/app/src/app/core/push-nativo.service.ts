import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { ES_NATIVO } from './refresh-store.js';
import { fcmNativoConfigurado } from './configuracion-nativa.js';

export interface PuertoPushNativo {
  permiso(): Promise<NotificationPermission>;
  solicitarPermiso(): Promise<NotificationPermission>;
  registrar(): Promise<void>;
  retirar(): Promise<void>;
  alToken(callback: (token: string) => void): Promise<PluginListenerHandle>;
  alError(callback: () => void): Promise<PluginListenerHandle>;
  alAccion(callback: (datos: unknown) => void): Promise<PluginListenerHandle>;
}
export const CARGAR_PUSH_NATIVO = new InjectionToken<(() => Promise<PuertoPushNativo>) | null>(
  'Cliente push Android',
  {
    factory: () =>
      inject(ES_NATIVO) && fcmNativoConfigurado()
        ? async () => {
            const { PushNotifications } = await import('@capacitor/push-notifications');
            const permiso = (valor: string): NotificationPermission =>
              valor === 'granted' || valor === 'denied' ? valor : 'default';
            return {
              permiso: async () => permiso((await PushNotifications.checkPermissions()).receive),
              solicitarPermiso: async () =>
                permiso((await PushNotifications.requestPermissions()).receive),
              registrar: () => PushNotifications.register(),
              retirar: () => PushNotifications.unregister(),
              alToken: (callback) =>
                PushNotifications.addListener('registration', (token) => callback(token.value)),
              alError: (callback) =>
                PushNotifications.addListener('registrationError', () => callback()),
              alAccion: (callback) =>
                PushNotifications.addListener('pushNotificationActionPerformed', (evento) =>
                  callback(evento.notification.data),
                ),
            };
          }
        : null,
  },
);

interface Registro {
  vigente: () => boolean;
  revision: number;
  cancelar: () => void;
  listeners: Set<PluginListenerHandle>;
  promesa: Promise<string> | null;
  timer?: ReturnType<typeof setTimeout>;
}
const fallo = () =>
  new Error('No se pudieron activar los avisos del dispositivo. Vuelve a intentar.');

@Injectable({ providedIn: 'root' })
export class PushNativoService {
  private readonly cargar = inject(CARGAR_PUSH_NATIVO);
  readonly soportado = this.cargar !== null;
  private puerto: Promise<PuertoPushNativo> | undefined;
  private revision = 0;
  private control: Registro | undefined;
  private retiro = Promise.resolve();
  private destruido = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.cancelarSolicitud();
    });
  }
  private obtener() {
    if (!this.cargar) return Promise.reject(fallo());
    this.puerto ??= this.cargar().catch(() => {
      this.puerto = undefined;
      throw fallo();
    });
    return this.puerto;
  }
  async permiso(): Promise<NotificationPermission> {
    if (!this.soportado) return 'denied';
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.obtener().then((p) => p.permiso()),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(fallo()), 5000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  solicitar(vigente: () => boolean = () => true): Promise<string> {
    if (!this.soportado || this.destruido) return Promise.reject(fallo());
    if (this.control?.promesa) return this.control.promesa;
    let cancelar = () => {};
    const cancelada = new Promise<never>((_, reject) => {
      cancelar = () => reject(new Error('Se canceló la activación de avisos.'));
    });
    const control: Registro = {
      vigente,
      revision: ++this.revision,
      cancelar,
      listeners: new Set(),
      promesa: null,
    };
    this.control = control;
    control.promesa = Promise.race([this.registrar(control), cancelada])
      .finally(() => {
        clearTimeout(control.timer);
        void Promise.allSettled([...control.listeners].map((listener) => listener.remove()));
        if (this.control === control) this.control = undefined;
      })
      .catch((error: unknown) => {
        if (control.revision === this.revision && !this.destruido)
          void this.retirar().catch(() => undefined);
        throw error;
      });
    return control.promesa;
  }

  private comprobar(control: Registro) {
    if (
      this.destruido ||
      this.control !== control ||
      control.revision !== this.revision ||
      !control.vigente()
    )
      throw fallo();
  }
  private async agregar(control: Registro, listener: Promise<PluginListenerHandle>) {
    const manejador = await listener;
    try {
      this.comprobar(control);
    } catch (error) {
      await manejador.remove().catch(() => undefined);
      throw error;
    }
    control.listeners.add(manejador);
  }
  private async registrar(control: Registro): Promise<string> {
    await this.retiro;
    this.comprobar(control);
    const puerto = await this.obtener();
    this.comprobar(control);
    const permiso = await puerto.solicitarPermiso();
    this.comprobar(control);
    if (permiso !== 'granted')
      throw new Error('El dispositivo bloqueó los avisos. Revisa sus permisos.');
    let registroIniciado = false;
    let recibir: (token: string) => void = () => {},
      rechazar: () => void = () => {};
    const respuesta = new Promise<string>((resolve, reject) => {
      recibir = (token) => {
        if (!registroIniciado) return;
        void (async () => {
          this.comprobar(control);
          const { pushRegistrarSchema } = await import('shared');
          this.comprobar(control);
          const valido = pushRegistrarSchema.parse({ tipo: 'fcm', token });
          if (valido.tipo === 'fcm') resolve(valido.token);
        })().catch(() => reject(fallo()));
      };
      rechazar = () => reject(fallo());
      control.timer = setTimeout(rechazar, 10000);
    });
    // El SDK puede responder mientras register sigue pendiente.
    void respuesta.catch(() => undefined);
    void (async () => {
      await this.agregar(control, puerto.alToken(recibir));
      await this.agregar(
        control,
        puerto.alError(() => {
          if (registroIniciado) rechazar();
        }),
      );
      this.comprobar(control);
      registroIniciado = true;
      await puerto.registrar();
      this.comprobar(control);
    })().catch(rechazar);
    return respuesta;
  }

  cancelarSolicitud(solicitud?: Promise<string>): void {
    if (this.control && (!solicitud || this.control.promesa === solicitud))
      void this.retirar().catch(() => undefined);
  }
  retirar(): Promise<void> {
    const anterior = this.control;
    this.revision++;
    anterior?.cancelar();
    if (!this.soportado) return Promise.resolve();
    this.retiro = this.retiro
      .catch(() => undefined)
      .then(async () => {
        await anterior?.promesa?.catch(() => undefined);
        await (await this.obtener()).retirar();
      });
    return this.retiro;
  }

  /** Solo registra el listener; no pide permiso ni registra un token. */
  async escucharAccion(callback: (datos: unknown) => void): Promise<PluginListenerHandle | null> {
    if (!this.soportado || this.destruido) return null;
    return (await this.obtener()).alAccion(callback);
  }
}
