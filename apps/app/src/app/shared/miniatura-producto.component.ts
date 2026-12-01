import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, cubeOutline, imageOutline } from 'ionicons/icons';
import { AccesoService } from '../core/acceso.service.js';
import { ApiClient } from '../core/api-client.js';
import { PreferenciasService } from '../core/preferencias.service.js';
import { RedService } from '../core/red.service.js';

@Component({
  selector: 'nu-miniatura-producto',
  imports: [IonIcon],
  template: `
    @if (url(); as src) {
      <img [src]="src" alt="" decoding="async" (error)="url.set('')" />
    } @else {
      <ion-icon [name]="archivoId() ? 'image-outline' : 'cube-outline'" aria-hidden="true" />
      @if (!archivoId() && puedeAgregar() && preferencias.permiteDescargaAutomatica()) {
        <button
          type="button"
          [attr.aria-label]="'Agregar imagen de ' + nombre()"
          (click)="agregar.emit()"
        >
          <span><ion-icon name="camera-outline" aria-hidden="true" /> Agregar imagen</span>
        </button>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      position: relative;
      isolation: isolate;
      background: var(--nu-surface-2);
      color: var(--nu-text-muted);
    }
    :host > ion-icon {
      font-size: var(--nu-miniatura-icono, 32px);
    }
    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    button {
      position: absolute;
      inset: 0;
      display: grid;
      align-items: end;
      justify-items: center;
      padding: var(--nu-space-8);
      min-height: var(--nu-touch-min);
      border-radius: inherit;
      background: transparent;
      font: inherit;
      color: var(--nu-primary);
      cursor: pointer;
    }
    button span {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--nu-space-4);
      min-height: 32px;
      padding-inline: var(--nu-space-8);
      border-radius: var(--nu-radius-etiqueta);
      background: var(--nu-surface);
      font-size: var(--nu-font-12);
      line-height: 1.25;
    }
    button ion-icon {
      flex: none;
      font-size: 20px;
    }
    button:hover,
    button:focus-visible {
      background: color-mix(in srgb, var(--nu-primary) 12%, transparent);
    }
    button:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: -4px;
    }
  `,
})
export class MiniaturaProductoComponent {
  readonly productoId = input.required<string>();
  readonly archivoId = input.required<string | null>();
  readonly nombre = input.required<string>();
  readonly puedeAgregar = input(false);
  readonly agregar = output<void>();
  readonly url = signal('');
  private readonly visible = signal(false);
  private readonly api = inject(ApiClient);
  private readonly red = inject(RedService);
  private readonly acceso = inject(AccesoService);
  readonly preferencias = inject(PreferenciasService);
  private readonly ambito = computed(() => {
    const perfil = this.acceso.sesion()?.perfil;
    return perfil ? `${perfil.empresa.id}/${perfil.membresia.id}/${perfil.usuario.id}` : null;
  });

  constructor() {
    addIcons({ cameraOutline, cubeOutline, imageOutline });
    const elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (typeof IntersectionObserver === 'undefined') {
      this.visible.set(true);
    } else {
      const observador = new IntersectionObserver((entradas) => {
        if (entradas.some((entrada) => entrada.isIntersecting)) {
          this.visible.set(true);
          observador.disconnect();
        }
      });
      observador.observe(elemento);
      inject(DestroyRef).onDestroy(() => observador.disconnect());
    }
    effect((limpiar) => {
      this.url.set('');
      if (
        !this.archivoId() ||
        !this.visible() ||
        !this.ambito() ||
        !this.red.enLinea() ||
        !this.preferencias.permiteDescargaAutomatica()
      )
        return;
      let url = '';
      const peticion = this.api
        .blob(`/productos/${this.productoId()}/imagen`, { variante: 'miniatura' })
        .subscribe({
          next: (blob) => {
            url = URL.createObjectURL(blob);
            this.url.set(url);
          },
          error: () => this.url.set(''),
        });
      limpiar(() => {
        peticion.unsubscribe();
        if (url) URL.revokeObjectURL(url);
      });
    });
  }
}
