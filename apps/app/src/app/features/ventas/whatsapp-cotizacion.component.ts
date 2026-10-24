import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  InjectionToken,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { cotizacionWhatsappSchema, idSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { CrmComandos } from '../crm/crm-comandos.js';

export const ABRIR_WHATSAPP_COTIZACION = new InjectionToken<(enlace: string) => void>(
  'ABRIR_WHATSAPP_COTIZACION',
  {
    factory: () => {
      const documento = inject(DOCUMENT);
      return (enlace) => {
        if (!documento.defaultView) throw new Error('No hay navegador disponible.');
        documento.defaultView.location.assign(enlace);
      };
    },
  },
);

@Component({
  selector: 'nu-whatsapp-cotizacion',
  imports: [IonButton],
  providers: [CrmComandos],
  template: `@if (accesoPermitido()) {
    <section aria-label="WhatsApp de la cotización">
      <ion-button fill="outline" [disabled]="!puedeAbrir() || guardando()" (click)="abrir()">{{
        guardando() ? 'Preparando mensaje…' : 'Enviar por WhatsApp'
      }}</ion-button>
      <p class="ayuda">Se abrirá el chat. Revisa el mensaje y confirma el envío en WhatsApp.</p>
      @if (acceso.permite({ capacidad: 'cotizacion_pdf', consulta: true })) {
        <p class="ayuda">Puedes adjuntar el PDF desde WhatsApp.</p>
      }
      @if (!red.enLinea()) {
        <p role="status">Conéctate para comprobar el contacto y abrir WhatsApp.</p>
      }
      @if (aviso()) {
        <p role="status">{{ aviso() }}</p>
      }
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
    </section>
  }`,
  styles: `
    section {
      margin-block: var(--nu-space-16);
      max-width: 40rem;
    }
    ion-button {
      margin: 0;
    }
    p {
      margin: var(--nu-space-8) 0 0;
    }
    .ayuda {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    [role='alert'] {
      color: var(--nu-danger);
    }
  `,
})
export class WhatsappCotizacionComponent {
  readonly id = input.required<string>();
  readonly version = input.required<number>();
  readonly clienteId = input.required<string>();
  readonly folio = input.required<string>();
  readonly deshabilitado = input(false);
  readonly guardando = signal(false);
  readonly aviso = signal('');
  readonly error = signal('');
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly comandos = inject(CrmComandos);
  private readonly navegar = inject(ABRIR_WHATSAPP_COTIZACION);
  private revision = 0;
  private destruido = false;
  readonly accesoPermitido = computed(
    () =>
      this.acceso.permite({ permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true }) &&
      this.acceso.permite({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true }),
  );
  readonly puedeAbrir = computed(
    () => this.accesoPermitido() && this.red.enLinea() && !this.deshabilitado(),
  );
  private readonly contexto = computed(() => {
    const s = this.acceso.sesion();
    return JSON.stringify([
      this.id(),
      this.version(),
      this.clienteId(),
      this.folio(),
      this.deshabilitado(),
      s?.perfil.usuario.id,
      s?.perfil.empresa.id,
      s?.perfil.membresia,
      s?.perfil.permisos,
      s?.suscripcion.capacidades,
      s?.suscripcion.modo,
      this.red.enLinea(),
    ]);
  });
  constructor() {
    const cambios = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.revision++;
        this.guardando.set(false);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      cambios.unsubscribe();
    });
    effect(() => {
      this.contexto();
      this.revision++;
      this.error.set('');
      this.aviso.set('');
      this.guardando.set(false);
    });
  }
  async abrir() {
    if (!this.puedeAbrir() || this.guardando()) return;
    const contexto = this.contexto(),
      revision = this.revision;
    const vigente = () =>
      !this.destruido &&
      revision === this.revision &&
      contexto === this.contexto() &&
      this.puedeAbrir();
    this.guardando.set(true);
    this.aviso.set('');
    this.error.set('');
    try {
      const r = await firstValueFrom(
        this.api.request(
          'POST',
          `/cotizaciones/${idSchema.parse(this.id())}/whatsapp`,
          cotizacionWhatsappSchema,
          { body: { version: this.version() }, silenciosa: true },
        ),
      );
      if (!vigente()) return;
      if (r.estado !== 'disponible') {
        this.aviso.set(
          r.estado === 'sin_consentimiento'
            ? 'El cliente no acepta mensajes de seguimiento. Revisa su autorización en la ficha.'
            : r.estado === 'sin_numero'
              ? 'Agrega el número de WhatsApp en la ficha del cliente.'
              : 'Corrige el número de WhatsApp en la ficha del cliente.',
        );
        return;
      }
      await this.comandos.actividad(
        this.clienteId(),
        'whatsapp',
        `Se solicitó abrir WhatsApp para la cotización ${this.folio()}.`,
      );
      if (vigente()) this.navegar(r.enlace_whatsapp);
    } catch (e) {
      if (vigente())
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo preparar el mensaje. Vuelve a intentar antes de abrir WhatsApp.',
        );
    } finally {
      if (!this.destruido && revision === this.revision && contexto === this.contexto())
        this.guardando.set(false);
    }
  }
}
