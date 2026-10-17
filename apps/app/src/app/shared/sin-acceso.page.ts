import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { BASE_NAVEGACION } from '../core/destinos.js';

@Component({
  selector: 'nu-sin-acceso',
  imports: [IonButton, IonContent, RouterLink],
  template: `
    <ion-content>
      <div class="p-6">
        <h1 class="m-0 text-3xl leading-tight text-nu-text">Acceso no disponible</h1>
        <p class="my-6 text-nu-text-muted">{{ mensaje() }}</p>
        <ion-button class="m-0" [routerLink]="base + '/inicio'">Volver al inicio</ion-button>
      </div>
    </ion-content>
  `,
  styles: `
    p {
      max-width: 40rem;
    }
  `,
})
export class SinAccesoPage {
  readonly base = inject(BASE_NAVEGACION);
  readonly motivo = input('');
  readonly mensaje = computed(() => {
    switch (this.motivo()) {
      case 'capacidad':
        return 'Tu plan no tiene esta función. Consulta las opciones en Ajustes.';
      case 'suscripcion':
        return 'La suscripción permite exportar datos. Consulta su estado en Ajustes.';
      default:
        return 'Tu cuenta no tiene permiso para entrar aquí. Pide acceso a la persona que administra el negocio.';
    }
  });
}
