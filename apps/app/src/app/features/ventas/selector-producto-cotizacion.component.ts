import { Component, computed, input, output } from '@angular/core';
import {
  IonModal,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonList,
  IonItem,
  IonLabel,
} from '@ionic/angular';
import { ImporteComponent } from '../../shared/importe.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';
import type { ProductoParaCotizar } from './producto-cotizacion.js';
import type { MonedaNegocio } from 'shared';
import { MiniaturaProductoComponent } from '../../shared/miniatura-producto.component.js';
@Component({
  selector: 'nu-selector-producto-cotizacion',
  imports: [
    IonModal,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonList,
    IonItem,
    IonLabel,
    ImporteComponent,
    EsqueletoListaComponent,
    MotionModalDirective,
    MiniaturaProductoComponent,
  ],
  template: `<ion-modal
    nuMotionModal
    class="nu-modal-compacto"
    [isOpen]="abierto()"
    (didDismiss)="cerrar.emit()"
    aria-labelledby="titulo-selector-producto"
    ><ng-template>
      <header class="nu-modal-cabecera">
        <div class="nu-modal-titulo-bloque">
          <span class="nu-modal-icono" aria-hidden="true">
            <ion-icon name="search-outline" />
          </span>
          <div>
            <h2 id="titulo-selector-producto" class="nu-modal-titulo">Elegir producto</h2>
            <p class="nu-modal-subtitulo">Busca por nombre, código o SKU para agregarlo.</p>
          </div>
        </div>
        <button type="button" class="nu-modal-cerrar" aria-label="Cerrar" (click)="cerrar.emit()">
          <ion-icon name="close-outline" aria-hidden="true" />
        </button>
      </header>
      <ion-content
        ><div class="nu-modal-cuerpo">
          <div class="nu-modal-seccion">
            <ion-input
              label="Buscar producto"
              labelPlacement="stacked"
              fill="outline"
              type="search"
              autocomplete="off"
              placeholder="Nombre, código o SKU"
              [maxlength]="120"
              [debounce]="250"
              (ionInput)="buscar($event)"
            />
          </div>
          <div class="nu-modal-seccion">
            @if (error()) {
              <p role="alert">{{ error() }}</p>
              <ion-button fill="outline" (click)="reintentar.emit()">Volver a intentar</ion-button>
            } @else if (cargando()) {
              <nu-esqueleto-lista [filas]="4" />
            } @else {
              <p class="ayuda" role="status">{{ visibles().length }} productos en esta página</p>
              <ion-list aria-label="Productos para cotizar">
                @for (p of visibles(); track p.id) {
                  <ion-item
                    [button]="true"
                    [detail]="false"
                    [disabled]="deshabilitado()"
                    (click)="elegir(p.id)"
                    lines="full"
                    ><nu-miniatura-producto
                      slot="start"
                      [productoId]="p.id"
                      [archivoId]="p.imagen_archivo_id ?? null"
                      [nombre]="p.nombre" /><ion-label
                      ><h2>{{ p.nombre }}</h2>
                      <p>{{ p.sku || 'Sin SKU' }} · {{ p.unidad }}</p>
                      <p>
                        {{ p.precio_incluye_iva ? 'Precio con IVA' : 'Precio sin IVA' }}
                      </p></ion-label
                    ><nu-importe slot="end" [monto]="p.precio" [moneda]="moneda()"
                  /></ion-item>
                }
              </ion-list>
              @if (!visibles().length) {
                <p>No hay productos activos con esta búsqueda. Puedes agregar una partida libre.</p>
              }
              @if (haySiguiente()) {
                <ion-button fill="outline" (click)="siguiente.emit()">Ver más productos</ion-button>
              }
            }
          </div>
        </div></ion-content
      ></ng-template
    ></ion-modal
  >`,
  styles: `
    ion-input {
      min-height: 48px;
      --border-radius: var(--nu-radius-control);
    }
    ion-button {
      min-height: 44px;
    }
    ion-list {
      padding: 0;
      border: 1px solid var(--nu-borde-suave);
      border-radius: 12px;
      overflow: hidden;
    }
    ion-item {
      --min-height: 92px;
      --padding-start: var(--nu-space-12);
      --inner-padding-end: var(--nu-space-12);
    }
    ion-label {
      min-width: 0;
    }
    nu-miniatura-producto {
      --nu-miniatura-icono: 24px;
      flex: none;
      width: clamp(48px, 12vw, 72px);
      aspect-ratio: 1;
      margin-inline: 0 var(--nu-space-12);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-control);
      overflow: hidden;
    }
    ion-label h2 {
      font-size: var(--nu-font-16);
      font-weight: 600;
      white-space: normal;
    }
    ion-label p,
    .ayuda {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    nu-importe {
      margin-inline-start: var(--nu-space-8);
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class SelectorProductoCotizacionComponent {
  readonly abierto = input(false);
  readonly moneda = input<MonedaNegocio>();
  readonly productos = input.required<readonly ProductoParaCotizar[]>();
  readonly cargando = input(false);
  readonly error = input('');
  readonly deshabilitado = input(false);
  readonly haySiguiente = input(false);
  readonly cerrar = output<void>();
  readonly seleccion = output<ProductoParaCotizar>();
  readonly busqueda = output<string>();
  readonly siguiente = output<void>();
  readonly reintentar = output<void>();
  readonly visibles = computed(() =>
    this.productos()
      .filter((p) => p.activo)
      .slice(0, 50),
  );
  elegir(id: string) {
    const p = this.visibles().find((p) => p.id === id);
    if (p && !this.deshabilitado() && !this.cargando()) this.seleccion.emit(p);
  }
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.busqueda.emit(e.detail.value ?? '');
  }
}
