import { Component, computed, input, linkedSignal } from '@angular/core';

@Component({
  selector: 'nu-avatar-iniciales',
  standalone: true,
  template: `
    @if (foto(); as url) {
      @if (!fotoFallida()) {
        <img [src]="url" alt="" referrerpolicy="no-referrer" (error)="fotoFallida.set(true)" />
      } @else {
        {{ iniciales() }}
      }
    } @else {
      {{ iniciales() }}
    }
  `,
  host: {
    'aria-hidden': 'true',
    '[class.con-estado]': 'activo()',
  },
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      flex: 0 0 44px;
      border-radius: 50%;
      border: 2px solid var(--nu-surface);
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-16);
      font-weight: 700;
      box-shadow: var(--nu-sombra-suave);
    }
    :host(.con-estado)::after {
      content: '';
      position: absolute;
      right: 0;
      bottom: 0;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--nu-success);
      border: 2px solid var(--nu-surface);
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: inherit;
    }
  `,
})
export class AvatarInicialesComponent {
  readonly nombre = input.required<string>();
  readonly foto = input<string | null | undefined>(null);
  readonly fotoFallida = linkedSignal({ source: this.foto, computation: () => false });
  readonly activo = input(false);
  readonly iniciales = computed(() => {
    const partes = this.nombre().normalize('NFC').trim().split(/\s+/u).filter(Boolean);
    const primera = Array.from(partes[0] ?? '')[0] ?? '?';
    const ultima = partes.length > 1 ? (Array.from(partes.at(-1) ?? '')[0] ?? '') : '';
    return `${primera}${ultima}`.toLocaleUpperCase('es-MX');
  });
}
