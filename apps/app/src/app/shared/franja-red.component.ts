import { Component, inject, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { RedService } from '../core/red.service.js';

@Component({
  selector: 'nu-franja-red',
  imports: [IonIcon],
  template: `
    <div role="status" aria-live="polite" aria-atomic="true">
      @if (!red.enLinea()) {
        <p>
          <ion-icon name="cloud-offline-outline" aria-hidden="true" />
          <span
            >Sin conexión. Tus cambios se enviarán cuando haya internet.
            @if (pendientes() !== null) {
              <span class="nu-cifra">Pendientes: {{ pendientes() }}.</span>
            }
          </span>
        </p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    p {
      display: flex;
      align-items: center;
      gap: var(--nu-space-8);
      margin: 0;
      padding: var(--nu-space-8) var(--nu-space-16);
      border-bottom: var(--nu-border-width) solid var(--nu-border);
      background: var(--nu-surface-2);
      color: var(--nu-text);
      font-size: var(--nu-font-14);
    }
    ion-icon {
      flex: 0 0 20px;
      width: 20px;
      height: 20px;
    }
  `,
})
export class FranjaRedComponent {
  readonly red = inject(RedService);
  /** T3 conectará la outbox; null evita anunciar un contador aún desconocido. */
  readonly pendientes = input<number | null>(null);
}
