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
        <p class="franja franja-offline">
          <span class="punto-estado punto-alerta" aria-hidden="true"></span>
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
      <p class="franja franja-sync">
        <span class="punto-estado punto-sync" aria-hidden="true"></span>
        <span>{{ estadoSync() }}</span
        ><a [routerLink]="rutaSync()">{{ textos.consultar }}</a>
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .franja {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin: 8px 16px 0;
      padding: 10px 14px;
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      color: var(--nu-text);
      font-size: var(--nu-font-14);
      box-shadow: var(--nu-sombra-suave);
      transition: border-color var(--oui-t3) var(--oui-emph);
    }
    .franja-offline {
      border-color: var(--nu-warning);
      background: var(--nu-warning-soft);
    }
    .franja-sync {
      border-color: color-mix(in srgb, var(--nu-primary) 40%, transparent);
    }
    .punto-estado {
      flex: none;
      width: 10px;
      height: 10px;
      border-radius: 50%;
    }
    .punto-alerta {
      background: var(--nu-warning);
    }
    .punto-sync {
      background: var(--nu-primary);
    }
    ion-icon {
      flex: 0 0 20px;
      width: 20px;
      height: 20px;
      color: var(--nu-warning);
    }
    a {
      color: var(--nu-primary);
      font-weight: var(--nu-font-semibold);
      min-height: var(--nu-touch-min);
      display: inline-flex;
      align-items: center;
      text-decoration: none;
    }
    .franja > span:not(.punto-estado) {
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
