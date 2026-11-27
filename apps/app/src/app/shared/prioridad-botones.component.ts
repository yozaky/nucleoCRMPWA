import { Component, input, output } from '@angular/core';

export type PrioridadTarea = 'baja' | 'media' | 'alta';

const OPCIONES_PRIORIDAD: readonly { valor: PrioridadTarea; etiqueta: string }[] = [
  { valor: 'baja', etiqueta: 'Baja' },
  { valor: 'media', etiqueta: 'Media' },
  { valor: 'alta', etiqueta: 'Alta' },
];

@Component({
  selector: 'nu-prioridad-botones',
  standalone: true,
  template: `
    <div class="seg-prioridad" role="group" aria-label="Prioridad">
      @for (opcion of opciones; track opcion.valor) {
        <button
          type="button"
          [class]="'opcion-' + opcion.valor"
          [attr.aria-pressed]="valor() === opcion.valor"
          [disabled]="deshabilitado()"
          (click)="elegir(opcion.valor)"
        >
          <span class="punto" aria-hidden="true"></span>
          <span>{{ opcion.etiqueta }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    .seg-prioridad {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: var(--nu-bg);
      border: 1px solid var(--nu-borde-suave);
    }
    .seg-prioridad button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 12px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-medium);
      cursor: pointer;
      transition:
        background var(--oui-t2) var(--oui-emph),
        color var(--oui-t2) var(--oui-emph),
        transform var(--oui-t2) var(--oui-spring);
    }
    .seg-prioridad button:hover:not(:disabled) {
      background: color-mix(in srgb, var(--nu-primary) 10%, transparent);
    }
    .seg-prioridad button:active:not(:disabled) {
      transform: scale(0.97);
    }
    .seg-prioridad button:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .seg-prioridad button[aria-pressed='true'] {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      font-weight: var(--nu-font-semibold);
      box-shadow: var(--nu-sombra-suave);
    }
    .punto {
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .opcion-baja .punto {
      background: var(--nu-success);
    }
    .opcion-media .punto {
      background: var(--nu-warning);
    }
    .opcion-alta .punto {
      background: var(--nu-danger);
    }
    .seg-prioridad button[aria-pressed='true'] .punto {
      background: currentColor;
    }
  `,
})
export class PrioridadBotonesComponent {
  readonly valor = input<string>('media');
  readonly deshabilitado = input(false);
  readonly valorChange = output<PrioridadTarea>();
  readonly opciones = OPCIONES_PRIORIDAD;

  elegir(prioridad: PrioridadTarea): void {
    if (this.deshabilitado()) return;
    this.valorChange.emit(prioridad);
  }
}
