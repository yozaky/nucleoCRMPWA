import { Component, input } from '@angular/core';

export type EstadoEtiqueta =
  | 'pendiente'
  | 'borrador'
  | 'enviada'
  | 'aceptada'
  | 'emitida'
  | 'pagada'
  | 'vencida'
  | 'cancelada'
  | 'rechazada'
  | 'convertida'
  | 'confirmado'
  | 'parcial'
  | 'surtido'
  | 'cancelado';

@Component({
  selector: 'nu-estado-etiqueta',
  standalone: true,
  template: '{{ estado() }}',
  host: { '[attr.data-estado]': 'estado()' },
  styles: `
    :host {
      display: inline-block;
      padding: var(--nu-space-4) var(--nu-space-8);
      border: var(--nu-border-width) solid currentColor;
      border-radius: var(--nu-radius-etiqueta);
      background: var(--nu-surface-2);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-regular);
      line-height: var(--nu-leading-heading);
      text-transform: capitalize;
      white-space: nowrap;
    }
    :host([data-estado='enviada']),
    :host([data-estado='emitida']) {
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
    }
    :host([data-estado='aceptada']),
    :host([data-estado='pagada']) {
      color: var(--nu-success);
    }
    :host([data-estado='vencida']) {
      color: var(--nu-danger);
    }
  `,
})
export class EstadoEtiquetaComponent {
  readonly estado = input.required<EstadoEtiqueta>();
}
