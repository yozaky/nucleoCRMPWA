import { Component, computed, input } from '@angular/core';
import { IonIcon, IonPopover } from '@ionic/angular';

let idSecuencia = 0;

@Component({
  selector: 'nu-ayuda-contextual',
  standalone: true,
  imports: [IonIcon, IonPopover],
  template: `
    <button
      type="button"
      class="boton-ayuda"
      [id]="idGenerado()"
      [attr.aria-label]="etiquetaCalculada()"
    >
      <ion-icon name="help-circle-outline" aria-hidden="true" />
    </button>
    <ion-popover [trigger]="idGenerado()" triggerAction="click" [dismissOnSelect]="false">
      <ng-template>
        <div class="contenido-ayuda" role="note">
          @if (titulo()) {
            <h3 class="titulo-ayuda">{{ titulo() }}</h3>
          }
          <p class="texto-ayuda">{{ texto() }}</p>
        </div>
      </ng-template>
    </ion-popover>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
    }
    .boton-ayuda {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      padding: 0;
      margin: 0 0 0 var(--nu-space-4);
      border: var(--nu-border-width) solid transparent;
      border-radius: var(--nu-radius-control);
      background: transparent;
      color: var(--nu-text-muted);
      cursor: pointer;
      transition:
        color 150ms ease-out,
        border-color 150ms ease-out;
    }
    .boton-ayuda:hover {
      color: var(--nu-primary);
      border-color: var(--nu-border);
    }
    .boton-ayuda:focus-visible {
      outline: var(--nu-focus-width) solid var(--nu-primary);
      outline-offset: 2px;
      color: var(--nu-primary);
    }
    .boton-ayuda ion-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .contenido-ayuda {
      padding: var(--nu-space-16);
      max-width: 320px;
      background: var(--nu-surface);
      color: var(--nu-text);
      font-family: inherit;
    }
    .titulo-ayuda {
      margin: 0 0 var(--nu-space-8) 0;
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
    }
    .texto-ayuda {
      margin: 0;
      font-size: var(--nu-font-12);
      line-height: 1.45;
      color: var(--nu-text-muted);
    }
  `,
})
export class AyudaContextualComponent {
  readonly id = input<string>('');
  readonly titulo = input<string>('');
  readonly texto = input.required<string>();
  readonly etiquetaAria = input<string>('Más información');

  private readonly instanciaId = ++idSecuencia;
  readonly idGenerado = computed(() => this.id() || `ayuda-ctx-${this.instanciaId}`);
  readonly etiquetaCalculada = computed(() => {
    const base = this.etiquetaAria();
    const t = this.titulo();
    return t ? `${base}: ${t}` : base;
  });
}
