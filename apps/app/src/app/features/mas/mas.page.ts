import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonItem, IonItemDivider, IonLabel, IonList } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
import { AlertasNavegacionService } from '../../core/alertas-navegacion.service.js';
import { BASE_NAVEGACION, DESTINOS, navegacionMovil, type Destino } from '../../core/destinos.js';
import { EstadoSyncService } from '../../core/estado-sync.service.js';
import { InstalarPwaComponent } from '../../shared/instalar-pwa.component.js';
import { CerrarSesionComponent } from '../../shared/cerrar-sesion.component.js';

@Component({
  selector: 'nu-mas',
  imports: [
    IonContent,
    IonIcon,
    IonItem,
    IonItemDivider,
    IonLabel,
    IonList,
    RouterLink,
    InstalarPwaComponent,
    CerrarSesionComponent,
  ],
  template: `
    <ion-content>
      <div class="mas">
        <h1 class="m-0 mb-6 text-3xl leading-tight text-nu-text">Más</h1>
        <ion-list class="m-0 p-0" lines="full">
          @for (grupo of grupos(); track grupo.nombre) {
            <ion-item-divider color="transparent">
              <ion-label>{{ grupo.nombre }}</ion-label>
            </ion-item-divider>
            @for (destino of grupo.destinos; track destino.ruta) {
              <ion-item
                [routerLink]="base + '/' + destino.ruta"
                [detail]="true"
                detailIcon="chevron-forward-outline"
              >
                <ion-icon slot="start" [name]="destino.icono" aria-hidden="true" />
                <ion-label>{{ destino.titulo }}</ion-label>
                @if (destino.ruta === 'cobranza' && alertas.alertaCobranza()) {
                  <span slot="end" class="alerta-dot" aria-hidden="true"></span>
                  <span class="sr-only">, notas vencidas</span>
                }
                @if (destino.ruta === 'inventario' && alertas.alertaInventario()) {
                  <span slot="end" class="alerta-dot" aria-hidden="true"></span>
                  <span class="sr-only">, existencias bajo mínimo</span>
                }
                @if (destino.ruta === 'sincronizacion' && pendientes(); as n) {
                  <span slot="end" class="insignia" aria-hidden="true">{{ n }}</span>
                  <span class="sr-only">, {{ n }} cambios pendientes de enviar</span>
                }
              </ion-item>
            }
          }
        </ion-list>
        <nu-instalar-pwa />
        <div class="pie-mas">
          <nu-cerrar-sesion class="en-lateral" />
        </div>
      </div>
    </ion-content>
  `,
  styles: `
    ion-item {
      --detail-icon-color: var(--nu-text-muted);
      --detail-icon-opacity: 1;
    }
    .mas {
      padding: 16px 24px 28px;
      max-inline-size: none;
      inline-size: 100%;
    }
    .pie-mas {
      margin-block-start: var(--nu-space-24);
      max-width: 40rem;
    }
    @media (min-width: 992px) {
      .mas {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
        gap: var(--nu-space-32);
        padding: var(--nu-space-32);
      }
      h1 {
        grid-column: 1 / -1;
        margin-block-end: 0;
      }
    }
    ion-list {
      max-width: 40rem;
    }
    ion-icon {
      width: 24px;
      height: 24px;
      color: var(--nu-text-muted);
    }
    ion-item-divider {
      --color: var(--nu-text-muted);
      min-height: calc(var(--nu-space-32) + var(--nu-space-8));
      border-color: var(--nu-border);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .insignia {
      display: inline-block;
      min-inline-size: calc(var(--nu-space-16) + var(--nu-space-4));
      padding: 0 var(--nu-space-4);
      border-radius: var(--nu-radius-etiqueta);
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      font-variant-numeric: tabular-nums;
      line-height: calc(var(--nu-space-16) + var(--nu-space-4));
      text-align: center;
    }
    .alerta-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background-color: var(--nu-danger);
      flex-shrink: 0;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      border: 0;
    }
  `,
})
export class MasPage {
  private readonly acceso = inject(AccesoService);
  readonly alertas = inject(AlertasNavegacionService);
  readonly base = inject(BASE_NAVEGACION);
  readonly pendientes = inject(EstadoSyncService).pendientes;
  private readonly destinos = computed(() => {
    const permitidos = DESTINOS.filter((destino) => this.acceso.permite(destino.acceso));
    const movil = navegacionMovil(permitidos);
    return movil.mas
      ? permitidos.filter((destino) => !movil.visibles.some((d) => d.ruta === destino.ruta))
      : permitidos;
  });
  /** Agrupa los destinos de "Más" preservando el orden del menú lateral. */
  readonly grupos = computed(() => {
    const orden: Destino['grupo'][] = ['Operación', 'Catálogo', 'Sistema'];
    return orden
      .map((nombre) => ({
        nombre,
        destinos: this.destinos().filter((d) => d.grupo === nombre),
      }))
      .filter((g) => g.destinos.length > 0);
  });
}
