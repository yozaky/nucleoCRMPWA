import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { downloadOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
@Component({
  selector: 'nu-comprobante-descarga',
  imports: [IonButton, IonIcon],
  styles: `
    :host {
      display: block;
      margin-block: var(--nu-space-24);
    }
    [role='alert'] {
      color: var(--nu-danger);
    }
  `,
  template: `<ion-button
      fill="outline"
      [disabled]="!habilitado() || cargando()"
      (click)="descargar()"
    >
      <ion-icon slot="start" name="download-outline" aria-hidden="true" />
      {{ cargando() ? 'Preparando comprobante…' : 'Descargar comprobante' }}
    </ion-button>
    @if (!red.enLinea()) {
      <p role="status">Conéctate para descargar el comprobante.</p>
    }
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }`,
})
export class ComprobanteDescargaComponent {
  readonly pagoId = input.required<string>();
  readonly archivoId = input.required<string>();
  readonly activa = input(true);
  readonly visita = input(0);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  readonly cargando = signal(false);
  readonly error = signal('');
  private destruido = false;
  readonly habilitado = computed(
    () =>
      this.activa() &&
      this.red.enLinea() &&
      !!this.acceso.sesion() &&
      this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true }),
  );
  constructor() {
    addIcons({ downloadOutline });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
  }
  async descargar() {
    if (!this.habilitado() || this.cargando()) return;
    const sesion = this.acceso.sesion(),
      pago = this.pagoId(),
      archivo = this.archivoId(),
      visita = this.visita(),
      vigente = () =>
        !this.destruido &&
        this.habilitado() &&
        this.acceso.sesion() === sesion &&
        this.pagoId() === pago &&
        this.archivoId() === archivo;
    const mismaVisita = () => vigente() && this.visita() === visita;
    this.cargando.set(true);
    this.error.set('');
    try {
      const contenido = await firstValueFrom(this.api.blob('/pagos/' + pago + '/comprobante'));
      if (!mismaVisita()) return;
      if (
        !contenido.size ||
        contenido.size > 5 * 1024 * 1024 ||
        !['application/pdf', 'image/webp'].includes(contenido.type)
      )
        throw new Error('Archivo inválido.');
      const url = URL.createObjectURL(contenido),
        enlace = document.createElement('a');
      try {
        enlace.href = url;
        enlace.download = 'comprobante.' + (contenido.type === 'application/pdf' ? 'pdf' : 'webp');
        enlace.hidden = true;
        enlace.rel = 'noopener';
        document.body.append(enlace);
        enlace.click();
      } finally {
        enlace.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e: unknown) {
      if (mismaVisita())
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo descargar el comprobante. Vuelve a intentar.',
        );
    } finally {
      if (!this.destruido) this.cargando.set(false);
    }
  }
}
