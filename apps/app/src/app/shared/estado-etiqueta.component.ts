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
      padding: var(--nu-space-4) var(--nu-space-8);
      border: var(--nu-border-width) solid currentColor;
      border-radius: var(--nu-radius-control);
      background: var(--nu-surface-2);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-12);
      font-weight: 600;
      line-height: 1.25;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      white-space: nowrap;
    }
    :host([data-estado='enviada']),
    :host([data-estado='emitida']) {
      background: color-mix(in srgb, var(--nu-primary) 12%, transparent);
      border-color: color-mix(in srgb, var(--nu-primary) 28%, transparent);
      color: var(--nu-primary);
    }
    :host([data-estado='aceptada']),
    :host([data-estado='pagada']) {
      background: color-mix(in srgb, var(--nu-success) 12%, transparent);
      border-color: color-mix(in srgb, var(--nu-success) 28%, transparent);
      color: var(--nu-success);
    }
    :host([data-estado='vencida']),
    :host([data-estado='cancelada']),
    :host([data-estado='cancelado']),
    :host([data-estado='rechazada']) {
      background: color-mix(in srgb, var(--nu-danger) 12%, transparent);
      border-color: color-mix(in srgb, var(--nu-danger) 28%, transparent);
      color: var(--nu-danger);
    }
    :host([data-estado='pendiente']),
    :host([data-estado='borrador']),
    :host([data-estado='parcial']) {
      background: color-mix(in srgb, var(--nu-warning) 12%, transparent);
      border-color: color-mix(in srgb, var(--nu-warning) 28%, transparent);
      color: var(--nu-warning);
    }
    :host([data-estado='convertida']),
    :host([data-estado='confirmado']),
    :host([data-estado='surtido']) {
      background: color-mix(in srgb, var(--nu-accent) 12%, transparent);
      border-color: color-mix(in srgb, var(--nu-accent) 28%, transparent);
      color: var(--nu-accent);
    }
  `,
})
export class EstadoEtiquetaComponent {
  readonly estado = input.required<EstadoEtiqueta>();
}
