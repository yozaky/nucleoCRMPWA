import { Component, inject, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { RouterLink } from '@angular/router';
import { RedService } from '../core/red.service.js';
import { TEXTOS_INTERFAZ } from '../core/textos-interfaz.js';

@Component({
  selector: 'nu-franja-red',
  imports: [IonIcon, RouterLink],
  template: `
    <div
      [attr.role]="!red.enLinea() ? 'status' : null"
      [attr.aria-live]="!red.enLinea() ? 'polite' : null"
      aria-atomic="true"
    >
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
    @if (estadoSync()) {
      <p>
        <span>{{ estadoSync() }}</span
        ><a [routerLink]="rutaSync()">{{ textos.consultar }}</a>
      </p>
    }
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
    a {
      color: var(--nu-primary);
      min-height: var(--nu-touch-min);
      display: inline-flex;
      align-items: center;
    }
    p {
      flex-wrap: wrap;
    }
    p > span {
      flex: 1;
      min-width: 0;
    }
  `,
})
export class FranjaRedComponent {
  readonly textos = TEXTOS_INTERFAZ.sincronizacion;
  readonly red = inject(RedService);
  /** null evita anunciar un contador aún desconocido. */
  readonly pendientes = input<number | null>(null);
  readonly estadoSync = input<string | null>(null);
  readonly rutaSync = input('/sincronizacion');
}
