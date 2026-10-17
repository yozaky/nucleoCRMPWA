import { Component, inject } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { InstalacionPwaService } from '../core/instalacion-pwa.service.js';

@Component({
  selector: 'nu-instalar-pwa',
  imports: [IonButton],
  template: `
    @if (pwa.iphone() || pwa.puedeInstalar() || pwa.instalando() || pwa.aviso()) {
      <section [attr.aria-labelledby]="tituloId">
        <h2 [id]="tituloId">Núcleo en tu dispositivo</h2>
        @if (pwa.iphone()) {
          <ol>
            <li>Abre esta página en Safari y toca Compartir en el menú de la página.</li>
            <li>Elige Agregar a pantalla de inicio.</li>
            <li>Si aparece Abrir como app, actívalo y toca Agregar.</li>
          </ol>
        } @else if (pwa.puedeInstalar() || pwa.instalando()) {
          <p>Abre Núcleo desde la pantalla de inicio de tu dispositivo.</p>
          <ion-button fill="outline" [disabled]="pwa.instalando()" (click)="pwa.instalar()">{{
            pwa.instalando() ? 'Abriendo instalación…' : 'Instalar Núcleo'
          }}</ion-button>
        }
        @if (pwa.aviso()) {
          <p role="status">{{ pwa.aviso() }}</p>
        }
      </section>
    }
  `,
  styles: `
    section {
      max-inline-size: 40rem;
      margin-block-start: var(--nu-space-24);
      padding-block-start: var(--nu-space-24);
      border-block-start: var(--nu-border-width) solid var(--nu-border);
    }
    h2 {
      margin: 0 0 var(--nu-space-8);
      font-size: var(--nu-font-20);
    }
    p {
      margin: 0 0 var(--nu-space-12);
      color: var(--nu-text-muted);
    }
    ol {
      padding-inline-start: var(--nu-space-24);
      margin: 0;
    }
    li + li {
      margin-block-start: var(--nu-space-8);
    }
    ion-button {
      margin: 0;
    }
    [role='status'] {
      margin-block-start: var(--nu-space-12);
    }
  `,
})
export class InstalarPwaComponent {
  private static secuencia = 0;
  readonly tituloId = `nu-instalar-${++InstalarPwaComponent.secuencia}`;
  readonly pwa = inject(InstalacionPwaService);
}
