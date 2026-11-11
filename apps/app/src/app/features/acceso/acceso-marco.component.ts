import { Component, inject, input } from '@angular/core';
import { IonContent, IonIcon } from '@ionic/angular';
import { TemaService } from '../../core/tema.service.js';

@Component({
  selector: 'nu-acceso-marco',
  standalone: true,
  imports: [IonContent, IonIcon],
  template: `
    <ion-content>
      <div class="pagina-acceso">
        <div class="tarjeta-acceso contenido">
          <header class="cabecera">
            <div class="fila-superior">
              <p class="marca">
                <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                  <path d="M5 27V5h5l12 15V5h5v22h-5L10 12v15Z" fill="currentColor" />
                </svg>
                <span>Núcleo</span>
              </p>
              <button
                type="button"
                class="boton-tema"
                (click)="tema.alternar()"
                [attr.aria-label]="
                  tema.esOscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
                "
                [title]="tema.esOscuro() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
              >
                <ion-icon
                  [name]="tema.esOscuro() ? 'sunny-outline' : 'moon-outline'"
                  aria-hidden="true"
                />
              </button>
            </div>
            <h1>{{ titulo() }}</h1>
            <p class="detalle">{{ descripcion() }}</p>
          </header>
          <div class="formulario"><ng-content /></div>
        </div>
      </div>
    </ion-content>
  `,
  styles: `
    :host {
      display: contents;
    }
    .pagina-acceso {
      display: flex;
      min-block-size: 100%;
      align-items: center;
      justify-content: center;
      padding: var(--nu-space-16);
      padding-block-start: max(var(--nu-space-24), env(safe-area-inset-top));
      padding-block-end: max(var(--nu-space-24), env(safe-area-inset-bottom));
      box-sizing: border-box;
    }
    @media (min-width: 600px) {
      .pagina-acceso {
        padding: var(--nu-space-32);
      }
    }
    .tarjeta-acceso {
      inline-size: 100%;
      max-inline-size: 28rem;
      background: color-mix(in srgb, var(--nu-surface) 90%, transparent);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid var(--nu-border);
      border-radius: 12px;
      padding: var(--nu-space-24);
      box-shadow:
        0 10px 30px -5px rgba(0, 0, 0, 0.06),
        0 0 0 1px var(--nu-border);
      box-sizing: border-box;
      transition:
        background-color 150ms ease-out,
        border-color 150ms ease-out,
        box-shadow 150ms ease-out;
    }
    @media (min-width: 600px) {
      .tarjeta-acceso {
        padding: var(--nu-space-32);
        box-shadow:
          0 14px 40px -6px rgba(0, 0, 0, 0.08),
          0 0 0 1px var(--nu-border);
      }
    }
    :host-context(.ion-palette-dark) .tarjeta-acceso {
      background: color-mix(in srgb, var(--nu-surface) 84%, transparent);
      box-shadow:
        0 16px 44px -8px rgba(0, 0, 0, 0.5),
        0 0 0 1px var(--nu-border);
    }
    .cabecera {
      margin-block-end: var(--nu-space-24);
      overflow-wrap: anywhere;
    }
    .fila-superior {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--nu-space-16);
      margin-block-end: var(--nu-space-20);
    }
    .marca {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      margin: 0;
      font-size: var(--nu-font-18, 1.125rem);
      font-weight: 600;
      color: var(--nu-text);
      letter-spacing: -0.01em;
    }
    .marca svg {
      inline-size: 28px;
      block-size: 28px;
      color: var(--nu-primary);
      flex-shrink: 0;
    }
    .boton-tema {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 40px;
      block-size: 40px;
      padding: 0;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control, 6px);
      color: var(--nu-text);
      cursor: pointer;
      transition:
        background-color 150ms ease-out,
        border-color 150ms ease-out,
        color 150ms ease-out;
    }
    .boton-tema:hover {
      background: var(--nu-primary-soft);
      border-color: var(--nu-primary);
      color: var(--nu-primary);
    }
    .boton-tema:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 2px;
    }
    .boton-tema ion-icon {
      font-size: 20px;
    }
    h1 {
      margin: 0 0 var(--nu-space-8);
      font-size: var(--nu-font-24, 1.5rem);
      font-weight: 600;
      color: var(--nu-text);
      letter-spacing: -0.02em;
    }
    .detalle {
      margin: 0;
      font-size: var(--nu-font-14, 0.875rem);
      color: var(--nu-text-muted);
      line-height: 1.45;
    }
    .formulario {
      min-inline-size: 0;
    }
  `,
})
export class AccesoMarcoComponent {
  readonly tema = inject(TemaService);
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
}
