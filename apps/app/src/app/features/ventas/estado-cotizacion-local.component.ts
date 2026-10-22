import { Component, input } from '@angular/core';

@Component({
  selector: 'nu-estado-cotizacion-local',
  template: `@if (revisar()) {
      Pendiente por revisar
    } @else if (pendiente()) {
      Pendiente de enviar
    }`,
  host: { '[class.revisar]': 'revisar()', '[hidden]': '!pendiente() && !revisar()' },
  styles: `
    :host {
      display: block;
      margin-top: var(--nu-space-4);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
      line-height: var(--nu-leading-body);
      overflow-wrap: anywhere;
    }
    :host(.revisar) {
      color: var(--nu-danger);
    }
    :host([hidden]) {
      display: none;
    }
  `,
})
export class EstadoCotizacionLocalComponent {
  readonly pendiente = input(false);
  readonly revisar = input(false);
}
