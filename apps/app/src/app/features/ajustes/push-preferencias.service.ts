import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom, timeout } from 'rxjs';
import {
  crearId,
  idSchema,
  dispositivoPublicoSchema,
  pushEstadoSchema,
  pushRegistrarSchema,
  pushConfiguracionSchema,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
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
    return {
      soportado: sw.isEnabled && globalThis.isSecureContext && typeof Notification !== 'undefined',
      permiso: () => (typeof Notification === 'undefined' ? 'denied' : Notification.permission),
      actual: () => firstValueFrom(sw.subscription.pipe(timeout(5000))),
      solicitar: (clave) => sw.requestSubscription({ serverPublicKey: clave }),
      retirar: () => sw.unsubscribe(),
    };
  },
});
@Injectable()
export class PushPreferenciasService {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly datos = inject(DatosDispositivoService);
  private readonly red = inject(RedService);
  private readonly web = inject(PUSH_WEB);
  private revision = 0;
  private clave: string | null = null;
  private referencia: ReturnType<AccesoService['sesion']> = null;
  readonly cargando = signal(false);
  readonly disponible = signal(false);
  readonly activa = signal(false);
  readonly bloqueada = signal(false);
  readonly aviso = signal('');
  readonly error = signal('');
  cancelar() {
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
      if (!this.web.soportado) {
        this.aviso.set('Este dispositivo no admite estos avisos. Puedes consultar tu bandeja.');
        return;
      }
      if (!config.webpush_disponible || !config.clave_publica) {
        this.aviso.set(
          'Los avisos no están disponibles en este momento. Puedes consultar tu bandeja.',
        );
        return;
      }
      this.clave = config.clave_publica;
      this.disponible.set(true);
      this.bloqueada.set(this.web.permiso() === 'denied');
      if (this.bloqueada()) {
        this.aviso.set('El navegador bloqueó los avisos. Cambia sus permisos para activarlos.');
        return;
      }
      const { datos, ambito } = await this.abrir(ref);
      const fila = await datos.base.meta.get('push:dispositivo');
      if (!vigente() || !datos.vigente(ambito)) return;
      const sub = await this.web.actual();
      if (!vigente()) return;
      if (fila?.valor && idSchema.safeParse(fila.valor).success) {
        const estado = await firstValueFrom(
          this.api.request('GET', `/dispositivos/${fila.valor}/push`, pushEstadoSchema, {
            silenciosa: true,
          }),
        );
        if (vigente()) this.activa.set(estado.activa && !!sub);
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
    let sub: PushSubscription | undefined;
    try {
      // Se solicita en la acción de la persona, antes de abrir la base o hacer otras peticiones.
      sub = await this.web.solicitar(clave);
      if (!vigente()) return;
      const entrada = pushRegistrarSchema.parse({
        tipo: 'webpush',
        endpoint: sub.endpoint,
        claves: sub.toJSON().keys,
      });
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
          body: { id, plataforma: 'web' },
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
        if (sub) await this.web.retirar().catch(() => undefined);
        this.bloqueada.set(this.web.permiso() === 'denied');
        this.activa.set(false);
        this.error.set(
          this.bloqueada()
            ? 'El navegador bloqueó los avisos. Revisa sus permisos.'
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
        await this.web.retirar();
      } catch {
        if (vigente())
          this.error.set(
            'Se retiraron los avisos de la cuenta. Revisa también los permisos del navegador.',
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
