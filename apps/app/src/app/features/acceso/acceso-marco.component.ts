import { Component, input } from '@angular/core';
import { IonContent } from '@ionic/angular';

@Component({
  selector: 'nu-acceso-marco',
  standalone: true,
  imports: [IonContent],
  template: `
    <ion-content>
      <div class="contenido">
        <header>
          <p class="marca">
            <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
              <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
            </svg>
            Núcleo
          </p>
          <h1>{{ titulo() }}</h1>
          <p class="detalle">{{ descripcion() }}</p>
        </header>
        <div class="formulario"><ng-content /></div>
      </div>
    </ion-content>
  `,
  styles: `
    :host {
      display: contents;
    }
    .contenido {
      max-inline-size: 32rem;
      padding: var(--nu-space-24);
      padding-block-start: max(var(--nu-space-32), env(safe-area-inset-top));
      padding-block-end: max(var(--nu-space-32), env(safe-area-inset-bottom));
    }
    @media (min-width: 768px) {
      .contenido {
        margin-inline-start: var(--nu-space-24);
        padding: var(--nu-space-48);
      }
    }
    @media (min-width: 992px) {
      .contenido {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 32rem);
        align-items: start;
        gap: var(--nu-space-48);
        max-inline-size: 75rem;
      }
    }
    .formulario {
      min-inline-size: 0;
    }
    header {
      overflow-wrap: anywhere;
    }
    header {
      margin-block-end: var(--nu-space-24);
    }
    .marca {
      display: flex;
      align-items: center;
      gap: var(--nu-space-8);
      margin: 0 0 var(--nu-space-32);
      font-weight: 600;
    }
    svg {
      inline-size: 32px;
      block-size: 32px;
      color: var(--nu-primary);
    }
    h1 {
      margin: 0 0 var(--nu-space-8);
    }
    .detalle {
      margin: 0;
      color: var(--nu-text-muted);
    }
  `,
})
export class AccesoMarcoComponent {
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
}
