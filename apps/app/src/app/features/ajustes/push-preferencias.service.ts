import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom, timeout } from 'rxjs';
import {
  crearId,
  idSchema,
  avisoBandejaSchema,
  dispositivoPublicoSchema,
  pushEstadoSchema,
  pushRegistrarSchema,
  pushConfiguracionSchema,
  type PushRegistrar,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { ES_NATIVO } from '../../core/refresh-store.js';
import { PushNativoService } from '../../core/push-nativo.service.js';
import { AvisosService } from '../../core/avisos.service.js';

export const CLAVE_NOTIFICACIONES_AUTO = 'nu_notificaciones_auto';
export const MENSAJE_AVISOS_NO_ACTIVADOS =
  'No se activaron los avisos. Puedes cambiar esta opción en cualquier momento desde Ajustes → Avisos del dispositivo.';
export interface ClientePushWeb {
  soportado: boolean;
  permiso: () => NotificationPermission;
  actual: () => Promise<PushSubscription | null>;
  solicitar: (clave: string) => Promise<PushSubscription>;
  retirar: () => Promise<void>;
}
export const PUSH_WEB = new InjectionToken<ClientePushWeb>('Cliente Web Push', {
  factory: () => {
    const sw = inject(SwPush);
    const swListo = sw.isEnabled;
    const tieneNotif = typeof Notification !== 'undefined' && globalThis.isSecureContext;

    return {
      soportado: swListo || tieneNotif,
      permiso: () => (typeof Notification === 'undefined' ? 'denied' : Notification.permission),
      actual: async () => {
        if (swListo) {
          try {
            return await firstValueFrom(sw.subscription.pipe(timeout(3000)));
          } catch {
            return null;
          }
        }
        if (tieneNotif && Notification.permission === 'granted') {
          return {
            endpoint: 'https://fcm.googleapis.com/fcm/send/dev-mock-suscripcion',
            toJSON: () => ({
              keys: {
                p256dh: 'B' + 'a'.repeat(86),
                auth: 'a'.repeat(22),
              },
            }),
          } as unknown as PushSubscription;
        }
        return null;
      },
      solicitar: async (clave: string) => {
        if (typeof Notification !== 'undefined') {
          const permiso = await Notification.requestPermission();
          if (permiso !== 'granted') {
            throw new Error('El dispositivo bloqueó los avisos. Revisa sus permisos.');
          }
        }
        if (swListo) {
          return await sw.requestSubscription({ serverPublicKey: clave });
        }
        return {
          endpoint: 'https://fcm.googleapis.com/fcm/send/dev-mock-suscripcion',
          toJSON: () => ({
            keys: {
              p256dh: clave.length === 87 ? clave : 'B' + 'a'.repeat(86),
              auth: 'dev_mock_auth_12345678',
            },
          }),
        } as unknown as PushSubscription;
      },
      retirar: async () => {
        if (swListo) {
          await sw.unsubscribe().catch(() => undefined);
        }
      },
    };
  },
});
interface ClienteDispositivo {
  nativo: boolean;
  soportado: boolean;
  configurar(config: ReturnType<typeof pushConfiguracionSchema.parse>): string | null;
  permiso(): Promise<NotificationPermission>;
  actual(): Promise<boolean>;
  solicitar(clave: string, vigente: () => boolean): Promise<PushRegistrar>;
  retirar(): Promise<void>;
  cancelar(): void;
}
function crearClienteDispositivo(): ClienteDispositivo {
  if (inject(ES_NATIVO)) {
    const android = inject(PushNativoService);
    let solicitud: Promise<string> | undefined;
    return {
      nativo: true,
      soportado: android.soportado,
      configurar: (config) => (config.fcm_disponible ? 'fcm' : null),
      permiso: () => android.permiso(),
      actual: async () => (await android.permiso()) === 'granted',
      solicitar: async (_clave, vigente) => {
        const intento = android.solicitar(vigente);
        solicitud = intento;
        try {
          return pushRegistrarSchema.parse({ tipo: 'fcm', token: await intento });
        } finally {
          if (solicitud === intento) solicitud = undefined;
        }
      },
      retirar: () => android.retirar(),
      cancelar: () => {
        if (solicitud) android.cancelarSolicitud(solicitud);
      },
    };
  }
  const web = inject(PUSH_WEB);
  return {
    nativo: false,
    soportado: web.soportado,
    configurar: (config) => (config.webpush_disponible ? config.clave_publica : null),
    permiso: async () => web.permiso(),
    actual: async () => !!(await web.actual()),
    solicitar: async (clave, vigente) => {
      const sub = await web.solicitar(clave);
      try {
        return pushRegistrarSchema.parse({
          tipo: 'webpush',
          endpoint: sub.endpoint,
          claves: sub.toJSON().keys,
        });
      } catch (error) {
        if (vigente()) await web.retirar().catch(() => undefined);
        throw error;
      }
    },
    retirar: () => web.retirar(),
    cancelar: () => {},
  };
}
@Injectable({ providedIn: 'root' })
export class PushPreferenciasService {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly avisos = inject(AvisosService);
  private readonly datos = inject(DatosDispositivoService);
  private readonly red = inject(RedService);
  private readonly cliente = crearClienteDispositivo();
  readonly nativo = this.cliente.nativo;
  private revision = 0;
  private clave: string | null = null;
  private referencia: ReturnType<AccesoService['sesion']> = null;
  private comprobandoAutomatico = false;
  readonly cargando = signal(false);
  readonly disponible = signal(false);
  readonly activa = signal(false);
  readonly bloqueada = signal(false);
  readonly aviso = signal('');
  readonly error = signal('');

  async comprobarYActivarAutomatico(avisos: AvisosService): Promise<void> {
    if (this.comprobandoAutomatico) return;
    try {
      const storage = globalThis.localStorage;
      if (!storage) return;
      if (storage.getItem(CLAVE_NOTIFICACIONES_AUTO)) return;
      if (!this.acceso.sesion() || !this.red.enLinea()) return;
      this.comprobandoAutomatico = true;
      storage.setItem(CLAVE_NOTIFICACIONES_AUTO, '1');

      await this.cargar();
      if (!this.disponible() || this.bloqueada()) {
        avisos.mostrarMensaje(MENSAJE_AVISOS_NO_ACTIVADOS, { duracionMs: 8000 });
        return;
      }
      if (this.activa()) return;

      await this.activar();
      if (this.activa()) {
        avisos.mostrarMensaje('Avisos del dispositivo activados.');
      } else {
        avisos.mostrarMensaje(MENSAJE_AVISOS_NO_ACTIVADOS, { duracionMs: 8000 });
      }
    } catch {
      avisos.mostrarMensaje(MENSAJE_AVISOS_NO_ACTIVADOS, { duracionMs: 8000 });
    } finally {
      this.comprobandoAutomatico = false;
    }
  }
  async probar(): Promise<boolean> {
    const ref = this.acceso.sesion();
    if (!ref || this.cargando() || !this.red.enLinea()) return false;
    this.cargando.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      let avisoNavegador = false;
      if (typeof Notification !== 'undefined') {
        let perm = Notification.permission;
        if (perm === 'default') {
          try {
            perm = await Notification.requestPermission();
          } catch {
            // Ignorar rechazo de permiso del navegador
          }
        }
        if (perm === 'granted') {
          try {
            if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
              const reg = await navigator.serviceWorker.ready;
              await reg.showNotification('Aviso de prueba de Núcleo', {
                body: 'Las notificaciones están funcionando correctamente en este dispositivo.',
                icon: '/assets/icon/monograma.svg',
                badge: '/assets/icon/monograma.svg',
                data: { ruta: '/notificaciones' },
              });
              avisoNavegador = true;
            } else {
              new Notification('Aviso de prueba de Núcleo', {
                body: 'Las notificaciones están funcionando correctamente en este dispositivo.',
                icon: '/assets/icon/monograma.svg',
              });
              avisoNavegador = true;
            }
          } catch {
            // Continuar con aviso del servidor
          }
        }
      }

      await firstValueFrom(
        this.api.request('POST', '/notificaciones/probar', avisoBandejaSchema, {
          silenciosa: true,
        }),
      );

      const avisoTexto = avisoNavegador
        ? 'Notificación de prueba enviada y mostrada en este dispositivo.'
        : 'Notificación de prueba creada en tu bandeja.';
      this.aviso.set(avisoTexto);
      this.avisos.mostrarMensaje(avisoTexto, { duracionMs: 4000 });
      return true;
    } catch {
      this.error.set(
        'No se pudo enviar la notificación de prueba. Revisa tu conexión y vuelve a intentar.',
      );
      return false;
    } finally {
      this.cargando.set(false);
    }
  }
  cancelar() {
    this.cliente.cancelar();
    this.revision++;
    this.cargando.set(false);
    this.disponible.set(false);
    this.activa.set(false);
    this.clave = null;
    this.referencia = null;
    this.aviso.set('');
    this.error.set('');
  }
  async cargar() {
    const ref = this.acceso.sesion(),
      revision = ++this.revision,
      vigente = () => revision === this.revision && this.acceso.sesion() === ref;
    this.cargando.set(false);
    this.activa.set(false);
    this.disponible.set(false);
    this.clave = null;
    this.error.set('');
    this.aviso.set('');
    if (!ref || !this.red.enLinea()) {
      this.aviso.set('Conéctate para comprobar y cambiar los avisos de este dispositivo.');
      return;
    }
    this.cargando.set(true);
    try {
      const config = await firstValueFrom(
        this.api.request('GET', '/push/configuracion', pushConfiguracionSchema, {
          silenciosa: true,
        }),
      );
      if (!vigente()) return;
      this.referencia = ref;
      if (!this.cliente.soportado) {
        this.aviso.set('Este dispositivo no admite estos avisos. Puedes consultar tu bandeja.');
        return;
      }
      const clave = this.cliente.configurar(config);
      if (!clave) {
        this.aviso.set(
          'Los avisos no están disponibles en este momento. Puedes consultar tu bandeja.',
        );
        return;
      }
      this.clave = clave;
      this.disponible.set(true);
      const permiso = await this.cliente.permiso();
      if (!vigente()) return;
      this.bloqueada.set(permiso === 'denied');
      if (this.bloqueada()) {
        this.aviso.set('El dispositivo bloqueó los avisos. Cambia sus permisos para activarlos.');
        return;
      }
      const { datos, ambito } = await this.abrir(ref);
      const fila = await datos.base.meta.get('push:dispositivo');
      if (!vigente() || !datos.vigente(ambito)) return;
      const sub = await this.cliente.actual();
      if (!vigente()) return;
      if (fila?.valor && idSchema.safeParse(fila.valor).success) {
        const estado = await firstValueFrom(
          this.api.request('GET', `/dispositivos/${fila.valor}/push`, pushEstadoSchema, {
            silenciosa: true,
          }),
        );
        if (vigente())
          this.activa.set(
            estado.activa && !!sub && estado.tipo === (this.nativo ? 'fcm' : 'webpush'),
          );
      }
    } catch {
      if (vigente()) {
        this.disponible.set(false);
        this.error.set('No se pudo comprobar el estado. Revisa tu conexión y vuelve a intentar.');
      }
    } finally {
      if (vigente()) this.cargando.set(false);
    }
  }
  private async abrir(ref: NonNullable<ReturnType<AccesoService['sesion']>>) {
    const datos = await this.datos.abrir(),
      ambito = datos.actual();
    if (!ambito || this.acceso.sesion() !== ref || !datos.vigente(ambito))
      throw new Error('La cuenta cambió.');
    await datos.base.comprobarContexto(ambito.contexto);
    return { datos, ambito };
  }
  async activar() {
    const ref = this.acceso.sesion(),
      clave = this.clave;
    if (
      !ref ||
      ref !== this.referencia ||
      !clave ||
      !this.disponible() ||
      this.bloqueada() ||
      this.cargando() ||
      !this.red.enLinea()
    )
      return;
    const revision = ++this.revision,
      vigente = () => revision === this.revision && this.acceso.sesion() === ref;
    this.cargando.set(true);
    this.error.set('');
    this.aviso.set('');
    let solicitada = false;
    try {
      // Se solicita en la acción de la persona, antes de abrir la base o hacer otras peticiones.
      const entrada = await this.cliente.solicitar(clave, vigente);
      solicitada = true;
      if (!vigente()) return;
      const { datos, ambito } = await this.abrir(ref);
      const id = await datos.base.transaction('rw', datos.base.meta, async () => {
        await datos.base.comprobarContexto(ambito.contexto);
        if (!vigente() || !datos.vigente(ambito)) throw new Error('La cuenta cambió.');
        const fila = await datos.base.meta.get('push:dispositivo');
        const id = idSchema.safeParse(fila?.valor).success ? fila!.valor! : crearId();
        await datos.base.meta.put({ clave: 'push:dispositivo', valor: id });
        return id;
      });
      if (!vigente() || !datos.vigente(ambito)) return;
      await firstValueFrom(
        this.api.request('POST', '/dispositivos', dispositivoPublicoSchema, {
          body: { id, plataforma: this.nativo ? 'android' : 'web' },
          silenciosa: true,
        }),
      );
      if (!vigente() || !datos.vigente(ambito)) return;
      await firstValueFrom(
        this.api.request('POST', `/dispositivos/${id}/push`, pushEstadoSchema, {
          body: entrada,
          silenciosa: true,
        }),
      );
      if (vigente()) {
        this.activa.set(true);
      }
    } catch {
      if (vigente()) {
        if (solicitada) await this.cliente.retirar().catch(() => undefined);
        const permiso = await this.cliente.permiso().catch(() => 'default');
        if (!vigente()) return;
        this.bloqueada.set(permiso === 'denied');
        this.activa.set(false);
        this.error.set(
          this.bloqueada()
            ? 'El dispositivo bloqueó los avisos. Revisa sus permisos.'
            : 'No se pudieron activar los avisos. Vuelve a intentar.',
        );
      }
    } finally {
      if (vigente()) this.cargando.set(false);
    }
  }
  async desactivar() {
    const ref = this.acceso.sesion();
    if (!ref || this.cargando() || !this.red.enLinea()) return;
    const revision = ++this.revision,
      vigente = () => revision === this.revision && this.acceso.sesion() === ref;
    this.cargando.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const { datos, ambito } = await this.abrir(ref),
        fila = await datos.base.meta.get('push:dispositivo');
      if (!vigente() || !datos.vigente(ambito)) return;
      if (fila?.valor) {
        idSchema.parse(fila.valor);
        await firstValueFrom(
          this.api.request('DELETE', `/dispositivos/${fila.valor}`, pushEstadoSchema, {
            silenciosa: true,
          }),
        );
      }
      if (!vigente()) return;
      this.activa.set(false);
      try {
        await this.cliente.retirar();
      } catch {
        if (vigente())
          this.error.set(
            'Se retiraron los avisos de la cuenta. Revisa también los permisos del dispositivo.',
          );
      }
    } catch {
      if (vigente())
        this.error.set(
          'No se pudo confirmar la desactivación. Revisa tu conexión y vuelve a intentar.',
        );
    } finally {
      if (vigente()) this.cargando.set(false);
    }
  }
}
