import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon } from '@ionic/angular';
import { BASE_NAVEGACION } from '../core/destinos.js';

@Component({
  selector: 'nu-sin-acceso',
  imports: [IonButton, IonContent, IonIcon, RouterLink],
  template: `
    <ion-content>
      <main class="sin-acceso">
        <section class="tarjeta-sin-acceso">
          <span class="icono-sin-acceso" aria-hidden="true">
            <ion-icon name="shield-checkmark-outline" />
          </span>
          <h1>Acceso no disponible</h1>
          <p>{{ mensaje() }}</p>
          <ion-button class="m-0" [routerLink]="base + '/inicio'">Volver al inicio</ion-button>
        </section>
      </main>
    </ion-content>
  `,
  styles: `
    .sin-acceso {
      padding: 36px 20px;
      display: grid;
      place-items: center;
    }
    .tarjeta-sin-acceso {
      width: 100%;
      max-width: 500px;
      padding: 32px 28px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-block-start: 3px solid var(--nu-warning);
      border-radius: var(--nu-radius-panel);
      box-shadow: var(--nu-elevacion-panel);
    }
    .icono-sin-acceso {
      display: inline-grid;
      place-items: center;
      inline-size: 56px;
      block-size: 56px;
      border-radius: 16px;
      background: var(--nu-warning-soft);
      color: var(--nu-warning);
      box-shadow: var(--nu-sombra-suave);
    }
    .icono-sin-acceso ion-icon {
      inline-size: 28px;
      block-size: 28px;
    }
    h1 {
      margin: 4px 0 0;
      font-size: var(--nu-font-24);
      font-weight: var(--nu-font-semibold);
      letter-spacing: -0.02em;
      color: var(--nu-text);
    }
    p {
      margin: 0 0 8px;
      max-width: 38ch;
      font-size: var(--nu-font-14);
      line-height: 1.5;
      color: var(--nu-text-muted);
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
