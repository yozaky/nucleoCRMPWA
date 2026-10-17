import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'nu-avatar-iniciales',
  standalone: true,
  template: '{{ iniciales() }}',
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      flex: 0 0 40px;
      border-radius: 50%;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
    }
  `,
})
export class AvatarInicialesComponent {
  readonly nombre = input.required<string>();
  readonly iniciales = computed(() => {
    const partes = this.nombre().normalize('NFC').trim().split(/\s+/u).filter(Boolean);
    const primera = Array.from(partes[0] ?? '')[0] ?? '?';
    const ultima = partes.length > 1 ? (Array.from(partes.at(-1) ?? '')[0] ?? '') : '';
    return `${primera}${ultima}`.toLocaleUpperCase('es-MX');
  });
}
