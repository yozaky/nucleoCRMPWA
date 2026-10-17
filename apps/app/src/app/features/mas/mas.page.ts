import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION, DESTINOS } from '../../core/destinos.js';
import { InstalarPwaComponent } from '../../shared/instalar-pwa.component.js';

@Component({
  selector: 'nu-mas',
  imports: [IonContent, IonIcon, IonItem, IonLabel, IonList, RouterLink, InstalarPwaComponent],
  template: `
    <ion-content>
      <div class="mas">
        <h1 class="m-0 mb-6 text-3xl leading-tight text-nu-text">Más</h1>
        <ion-list class="m-0 p-0" lines="full">
          @for (destino of destinos(); track destino.ruta) {
            <ion-item
              [routerLink]="base + '/' + destino.ruta"
              [detail]="true"
              detailIcon="chevron-forward-outline"
            >
              <ion-icon slot="start" [name]="destino.icono" aria-hidden="true" />
              <ion-label>{{ destino.titulo }}</ion-label>
            </ion-item>
          }
        </ion-list>
        <nu-instalar-pwa />
      </div>
    </ion-content>
  `,
  styles: `
    ion-item {
      --detail-icon-color: var(--nu-text-muted);
      --detail-icon-opacity: 1;
    }
    .mas {
      padding: var(--nu-space-24);
      max-inline-size: 75rem;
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
  `,
})
export class MasPage {
  private readonly acceso = inject(AccesoService);
  readonly base = inject(BASE_NAVEGACION);
  readonly destinos = computed(() =>
    DESTINOS.filter((destino) => !destino.movil && this.acceso.permite(destino.acceso)),
  );
}
