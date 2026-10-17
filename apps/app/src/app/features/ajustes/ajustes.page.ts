import { Component, inject } from '@angular/core';
import { IonContent, IonItem, IonList, IonRadio, IonRadioGroup } from '@ionic/angular';
import { TemaService } from '../../core/tema.service.js';
import { CerrarSesionComponent } from '../../shared/cerrar-sesion.component.js';

@Component({
  selector: 'nu-ajustes',
  standalone: true,
  imports: [IonContent, IonItem, IonList, IonRadio, IonRadioGroup, CerrarSesionComponent],
  template: `
    <ion-content>
      <div class="p-6">
        <h1 class="m-0 text-3xl leading-tight text-nu-text">Ajustes</h1>
        <section class="mt-6" aria-labelledby="tema-titulo">
          <h2 id="tema-titulo" class="mt-0 mb-4">Tema</h2>
          <ion-radio-group
            aria-labelledby="tema-titulo"
            [value]="tema.preferencia()"
            (ionChange)="tema.cambiar($event.detail.value)"
          >
            <ion-list lines="full">
              <ion-item
                ><ion-radio value="sistema" justify="space-between">Sistema</ion-radio></ion-item
              >
              <ion-item
                ><ion-radio value="claro" justify="space-between">Claro</ion-radio></ion-item
              >
              <ion-item
                ><ion-radio value="oscuro" justify="space-between">Oscuro</ion-radio></ion-item
              >
            </ion-list>
          </ion-radio-group>
          <p class="mt-3 mb-0 text-sm text-nu-text-muted">Sistema usa el tema de tu dispositivo.</p>
          @if (tema.aviso()) {
            <p class="mt-3 mb-0 text-sm text-nu-warning" role="status">{{ tema.aviso() }}</p>
          }
        </section>
        <nu-cerrar-sesion />
      </div>
    </ion-content>
  `,
  styles: `
    section {
      max-inline-size: 40rem;
    }
    ion-list {
      padding: 0;
      border-block-start: var(--nu-border-width) solid var(--nu-border);
    }
    ion-radio {
      width: 100%;
      min-height: var(--nu-touch-min);
      --color: var(--nu-border);
      --color-checked: var(--nu-primary);
      font-size: var(--nu-font-16);
    }
  `,
})
export class AjustesPage {
  readonly tema = inject(TemaService);
}
