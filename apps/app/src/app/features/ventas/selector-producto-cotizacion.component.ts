import { Component, computed, input, output } from '@angular/core';
import {
  IonModal,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonContent,
  IonInput,
  IonList,
  IonItem,
  IonLabel,
} from '@ionic/angular';
import { ImporteComponent } from '../../shared/importe.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import type { ProductoParaCotizar } from './producto-cotizacion.js';
@Component({
  selector: 'nu-selector-producto-cotizacion',
  imports: [
    IonModal,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonInput,
    IonList,
    IonItem,
    IonLabel,
    ImporteComponent,
    EsqueletoListaComponent,
  ],
  template: `<ion-modal
    [isOpen]="abierto()"
    (didDismiss)="cerrar.emit()"
    aria-labelledby="titulo-selector-producto"
    ><ng-template>
      <ion-header
        ><ion-toolbar
          ><ion-title id="titulo-selector-producto">Elegir producto</ion-title
          ><ion-buttons slot="end"
            ><ion-button (click)="cerrar.emit()">Cerrar</ion-button></ion-buttons
          ></ion-toolbar
        ></ion-header
      >
      <ion-content
        ><div class="selector">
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
                  ><ion-label
                    ><h2>{{ p.nombre }}</h2>
                    <p>{{ p.sku || 'Sin SKU' }} · {{ p.unidad }}</p>
                    <p>
                      {{ p.precio_incluye_iva ? 'Precio con IVA' : 'Precio sin IVA' }}
                    </p></ion-label
                  ><nu-importe slot="end" [monto]="p.precio"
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
        </div></ion-content
      ></ng-template
    ></ion-modal
  >`,
  styles: `
    .selector {
      padding: var(--nu-space-16);
    }
    ion-input {
      min-height: 48px;
      --border-radius: var(--nu-radius-control);
    }
    ion-button {
      min-height: 44px;
    }
    ion-item {
      --min-height: 88px;
      --padding-start: var(--nu-space-12);
      --inner-padding-end: var(--nu-space-12);
    }
    ion-label {
      min-width: 0;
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
      min-width: 6rem;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class SelectorProductoCotizacionComponent {
  readonly abierto = input(false);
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
