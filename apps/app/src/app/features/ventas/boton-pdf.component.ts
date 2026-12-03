import {
  Component,
  DestroyRef,
  ElementRef,
  viewChild,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { documentTextOutline } from 'ionicons/icons';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import type { ArchivoPdf } from './archivo-pdf.js';
import { PdfVistaComponent } from './pdf-vista.component.js';
@Component({
  selector: 'nu-boton-pdf',
  imports: [IonButton, IonIcon, PdfVistaComponent],
  template: `@if (disponible()) {
      <ion-button
        #disparador
        fill="outline"
        [disabled]="deshabilitado() || cargando() || (!local() && !red.enLinea())"
        (click)="abrir()"
      >
        <ion-icon slot="start" name="document-text-outline" aria-hidden="true" />
        {{ etiqueta() }}
      </ion-button>
    }
    @if (cargando()) {
      <p role="status">Preparando PDF…</p>
    }
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    @defer (when archivo()) {
      <nu-pdf-vista [archivo]="archivo()" (cerrar)="cerrarVista()" />
    }`,
})
export class BotonPdfComponent {
  readonly cargar = input.required<() => Promise<ArchivoPdf>>();
  readonly referencia = input.required<string>();
  readonly deshabilitado = input(false);
  readonly local = input(false);
  readonly ambito = input<'ventas' | 'privacidad'>('ventas');
  readonly etiqueta = input('Ver PDF');
  readonly archivo = signal<ArchivoPdf | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  private readonly acceso = inject(AccesoService);
  protected readonly red = inject(RedService);
  readonly disponible = computed(() =>
    this.ambito() === 'privacidad'
      ? this.acceso.permite({ permiso: 'privacidad.administrar', consulta: true }) &&
        this.acceso.permite({ permiso: 'datos.exportar' }) &&
        this.acceso.permite({ permiso: 'clientes.ver' })
      : this.acceso.permite({ capacidad: 'cotizacion_pdf', consulta: true }) &&
        this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }) &&
        this.acceso.permite({ permiso: 'clientes.ver' }),
  );
  private readonly disparador = viewChild<unknown, ElementRef<HTMLElement>>('disparador', {
    read: ElementRef,
  });
  cerrarVista() {
    this.revision++;
    this.archivo.set(null);
    this.error.set('');
    this.cargando.set(false);
    const contexto = this.contexto;
    requestAnimationFrame(() => {
      if (this.destruido || this.contexto !== contexto) return;
      const elemento = this.disparador()?.nativeElement;
      const boton = elemento?.shadowRoot?.querySelector<HTMLButtonElement>('button');
      if (boton?.isConnected && !boton.disabled) boton.focus({ preventScroll: true });
    });
  }
  private revision = 0;
  private destruido = false;
  private contexto = '';
  private cache: { referencia: string; archivo: ArchivoPdf } | null = null;
  constructor() {
    addIcons({ documentTextOutline });
    effect(() => {
      const s = this.acceso.sesion()?.perfil ?? this.acceso.local();
      const contexto = [
        this.referencia(),
        s?.usuario.id,
        s?.empresa.id,
        s?.membresia.id,
        s?.membresia.rol,
        this.disponible(),
      ].join(':');
      if (contexto !== this.contexto) {
        this.contexto = contexto;
        this.limpiar();
      }
    });
    const sub = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) this.limpiar();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      sub.unsubscribe();
      this.limpiar();
    });
  }
  private limpiarCache() {
    if (this.cache?.archivo.url) {
      try {
        URL.revokeObjectURL(this.cache.archivo.url);
      } catch {
        // Entornos sin soporte de revocación conservan la limpieza de memoria por recolector.
      }
    }
    this.cache = null;
  }
  limpiar() {
    this.revision++;
    this.limpiarCache();
    this.archivo.set(null);
    this.error.set('');
    this.cargando.set(false);
  }
  async abrir() {
    if (
      !this.disponible() ||
      this.deshabilitado() ||
      (!this.local() && !this.red.enLinea()) ||
      this.cargando()
    )
      return;
    const ref = this.referencia();
    if (this.cache && this.cache.referencia === ref) {
      this.archivo.set(this.cache.archivo);
      return;
    }
    const revision = ++this.revision;
    this.error.set('');
    this.cargando.set(true);
    try {
      const archivo = await this.cargar()();
      if (!this.destruido && revision === this.revision && this.disponible()) {
        this.limpiarCache();
        let url: string | undefined;
        try {
          url = URL.createObjectURL(archivo.contenido);
        } catch {
          // Si el entorno no soporta createObjectURL se continúa con el blob directo.
        }
        if (url) archivo.url = url;
        this.cache = { referencia: ref, archivo };
        this.archivo.set(archivo);
      }
    } catch (e) {
      if (!this.destruido && revision === this.revision)
        this.error.set(
          e instanceof ApiError ? e.message : 'No se pudo preparar el PDF. Vuelve a intentar.',
        );
    } finally {
      if (!this.destruido && revision === this.revision) this.cargando.set(false);
    }
  }
}
