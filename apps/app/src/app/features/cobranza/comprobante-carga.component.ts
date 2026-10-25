import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  DestroyRef,
} from '@angular/core';
import { IonButton } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { comprobanteRespuestaSchema } from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
@Component({
  selector: 'nu-comprobante-carga',
  imports: [IonButton],
  styles: `
    :host {
      display: block;
      margin-block: var(--nu-space-24);
    }
    h2 {
      font-size: var(--nu-font-18);
      font-weight: 600;
      margin: 0 0 var(--nu-space-12);
    }
    label {
      display: block;
      margin-block-end: var(--nu-space-8);
    }
    input {
      width: 100%;
      min-height: 48px;
      padding: var(--nu-space-8);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control);
      background: var(--nu-surface);
      color: var(--nu-text);
    }
    .ayuda {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    [role='alert'] {
      color: var(--nu-danger);
    }
  `,
  template: `<section aria-labelledby="comprobante-titulo">
    <h2 id="comprobante-titulo">Comprobante del pago</h2>
    @if (archivoId()) {
      <p role="status">Comprobante adjunto.</p>
      <ion-button
        fill="outline"
        [disabled]="!habilitado() || cargando()"
        (click)="cambio.emit(null)"
        >Quitar comprobante</ion-button
      >
    } @else {
      <label for="comprobante-pago">Archivo opcional</label
      ><input
        id="comprobante-pago"
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        [disabled]="!habilitado() || cargando()"
        (change)="seleccionar($event)"
        aria-describedby="comprobante-ayuda"
      />
    }
    <p class="ayuda" id="comprobante-ayuda">
      PDF, JPEG, PNG o WebP de hasta 5 MiB. Elige primero un cliente. Se necesita conexión para
      adjuntarlo.
    </p>
    @if (cargando()) {
      <p role="status">Subiendo comprobante.</p>
    }
    @if (error()) {
      <p role="alert">{{ error() }}</p>
      <ion-button fill="outline" [disabled]="cargando()" (click)="omitir()"
        >Continuar sin comprobante</ion-button
      >
    }
  </section>`,
})
export class ComprobanteCargaComponent {
  readonly clienteId = input.required<string>();
  readonly archivoId = input<string | null>(null);
  readonly bloqueado = input(false);
  readonly cambio = output<string | null>();
  readonly ocupacion = output<boolean>();
  readonly pendiente = output<boolean>();
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly cargando = signal(false);
  readonly error = signal('');
  private destruido = false;
  readonly habilitado = computed(
    () =>
      !!this.clienteId() &&
      !this.bloqueado() &&
      this.red.enLinea() &&
      !!this.acceso.sesion() &&
      this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true }),
  );
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
    effect(() => {
      this.clienteId();
      this.acceso.sesion();
      this.error.set('');
      this.pendiente.emit(false);
    });
  }
  omitir() {
    if (this.cargando()) return;
    this.error.set('');
    this.cambio.emit(null);
    this.pendiente.emit(false);
  }
  seleccionar(e: Event) {
    const campo = e.target;
    if (!(campo instanceof HTMLInputElement)) return;
    const archivo = campo.files?.[0];
    campo.value = '';
    if (archivo) void this.subir(archivo);
  }
  async subir(archivo: File) {
    if (!this.habilitado() || this.cargando()) return;
    this.error.set('');
    this.pendiente.emit(true);
    if (!archivo.size || archivo.size > 5 * 1024 * 1024) {
      this.error.set('Elige un archivo de hasta 5 MiB.');
      return;
    }
    const sesion = this.acceso.sesion(),
      cliente = this.clienteId(),
      vigente = () =>
        !this.destruido &&
        this.acceso.sesion() === sesion &&
        this.clienteId() === cliente &&
        this.red.enLinea() &&
        this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true });
    const body = new FormData();
    body.set('cliente_id', cliente);
    body.set('comprobante', archivo);
    this.cargando.set(true);
    this.ocupacion.emit(true);
    try {
      const f = await firstValueFrom(
        this.api.request('POST', '/pagos/comprobantes', comprobanteRespuestaSchema, {
          body,
          silenciosa: true,
        }),
      );
      if (!vigente()) return;
      if (f.empresa_id !== sesion?.perfil.empresa.id || f.subido_por !== sesion.perfil.membresia.id)
        throw new Error('Autor distinto.');
      this.cambio.emit(f.id);
      this.pendiente.emit(false);
    } catch (e: unknown) {
      if (vigente())
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo confirmar la subida. Elige de nuevo el archivo antes de registrar el pago.',
        );
    } finally {
      this.cargando.set(false);
      if (!this.destruido) this.ocupacion.emit(false);
    }
  }
}
