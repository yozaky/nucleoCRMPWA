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
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border: 1px solid color-mix(in srgb, currentColor 28%, transparent);
      border-radius: 999px;
      background: var(--nu-surface-2);
      color: var(--nu-text-muted);
      font-size: 0.8125rem;
      font-weight: var(--nu-font-semibold);
      line-height: 1.3;
      text-transform: capitalize;
      white-space: nowrap;
    }
    :host([data-estado='enviada']),
    :host([data-estado='emitida']),
    :host([data-estado='convertida']),
    :host([data-estado='confirmado']) {
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
    }
    :host([data-estado='aceptada']),
    :host([data-estado='pagada']),
    :host([data-estado='surtido']) {
      background: var(--nu-success-soft);
      color: var(--nu-success);
    }
    :host([data-estado='parcial']) {
      background: var(--nu-warning-soft);
      color: var(--nu-warning);
    }
    :host([data-estado='vencida']),
    :host([data-estado='cancelada']),
    :host([data-estado='cancelado']),
    :host([data-estado='rechazada']) {
      background: var(--nu-danger-soft);
      color: var(--nu-danger);
    }
  `,
})
export class EstadoEtiquetaComponent {
  readonly estado = input.required<EstadoEtiqueta>();
}
