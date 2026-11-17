import { Component, input } from '@angular/core';

/**
 * Estado local de un documento guardado en el dispositivo:
 * "Pendiente de enviar" (dorado) o "Pendiente por revisar" (rojo).
 * Oculto cuando el documento ya está sincronizado.
 */
@Component({
  selector: 'nu-estado-local',
  template: `@if (revisar()) {
      Pendiente por revisar
    } @else if (pendiente()) {
      Pendiente de enviar
    }`,
  host: {
    '[class.revisar]': 'revisar()',
    '[hidden]': '!pendiente() && !revisar()',
  },
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--nu-space-4);
      margin-top: var(--nu-space-4);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
      line-height: var(--nu-leading-body);
      overflow-wrap: anywhere;
    }
    :host::before {
      content: '';
      flex-shrink: 0;
      inline-size: var(--nu-space-8);
      block-size: var(--nu-space-8);
      border-radius: 50%;
      background: var(--nu-warning);
    }
    :host(.revisar) {
      color: var(--nu-danger);
      font-weight: var(--nu-font-medium);
    }
    :host(.revisar)::before {
      background: var(--nu-danger);
    }
    :host([hidden]) {
      display: none;
    }
  `,
})
export class EstadoLocalComponent {
  readonly pendiente = input(false);
  readonly revisar = input(false);
}
