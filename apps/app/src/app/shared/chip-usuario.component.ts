import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon, IonPopover } from '@ionic/angular';
import { AccesoService } from '../core/acceso.service.js';
import { AvatarInicialesComponent } from './avatar-iniciales.component.js';
import { CerrarSesionComponent } from './cerrar-sesion.component.js';

/** Identidad de sesión en la barra superior: iniciales, nombre y menú de cuenta. */
@Component({
  selector: 'nu-chip-usuario',
  standalone: true,
  imports: [RouterLink, IonIcon, IonPopover, AvatarInicialesComponent, CerrarSesionComponent],
  template: `
    @if (nombre(); as quien) {
      <button
        type="button"
        class="chip"
        (click)="abrir($event)"
        aria-haspopup="menu"
        [attr.aria-expanded]="abierto()"
      >
        <nu-avatar-iniciales [nombre]="quien" />
        <span class="nombre">{{ quien }}</span>
        <span class="sr-only">, Mi cuenta</span>
        <ion-icon class="flecha" name="chevron-down-outline" aria-hidden="true" />
      </button>
      <ion-popover
        [isOpen]="abierto()"
        [event]="evento()"
        (didDismiss)="abierto.set(false)"
        class="menu-cuenta"
      >
        <ng-template>
          <div class="menu" role="menu" aria-label="Mi cuenta">
            <div class="cabecera-menu">
              <p class="titulo">Mi cuenta</p>
              <p class="nombre">{{ nombre() }}</p>
              @if (correo()) {
                <p class="correo">{{ correo() }}</p>
              }
            </div>
            <a routerLink="/ajustes" (click)="abierto.set(false)">
              <ion-icon name="settings-outline" aria-hidden="true" />
              <span>Ajustes</span>
            </a>
            <nu-cerrar-sesion class="en-menu" />
          </div>
        </ng-template>
      </ion-popover>
    }
  `,
  styles: `
    .chip {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      min-block-size: var(--nu-touch-min);
      padding: var(--nu-space-4) var(--nu-space-12) var(--nu-space-4) var(--nu-space-4);
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-etiqueta);
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-14);
      cursor: pointer;
      transition: 150ms ease-out;
    }
    .chip:hover {
      border-color: var(--nu-primary);
      background: var(--nu-primary-soft);
    }
    .chip:focus-visible {
      outline: var(--nu-focus-width) solid var(--nu-primary);
      outline-offset: var(--nu-focus-offset);
    }
    .nombre {
      font-weight: var(--nu-font-semibold);
      max-inline-size: 11rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .flecha {
      inline-size: 14px;
      block-size: 14px;
      color: var(--nu-text-muted);
    }
    @media (max-width: 479px) {
      .chip {
        padding: var(--nu-space-4) var(--nu-space-8) var(--nu-space-4) var(--nu-space-4);
        gap: var(--nu-space-4);
      }
      .chip .nombre {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
    .menu {
      display: flex;
      flex-direction: column;
      gap: var(--nu-space-12);
      padding: var(--nu-space-16);
      min-inline-size: 240px;
    }
    .cabecera-menu {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-block-end: var(--nu-space-12);
      border-block-end: 1px solid var(--nu-borde-suave);
    }
    .titulo {
      margin: 0;
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--nu-text-muted);
    }
    .cabecera-menu .nombre,
    .correo {
      margin: 0;
      max-inline-size: none;
    }
    .correo {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
      overflow-wrap: anywhere;
    }
    .menu a {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      min-block-size: var(--nu-touch-min);
      padding: 0 var(--nu-space-8);
      border-radius: var(--nu-radius-control);
      color: var(--nu-text);
      text-decoration: none;
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-medium);
    }
    .menu a:hover {
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
    }
    .menu a ion-icon {
      inline-size: 18px;
      block-size: 18px;
      color: var(--nu-primary);
    }
  `,
})
export class ChipUsuarioComponent {
  private readonly acceso = inject(AccesoService);
  readonly abierto = signal(false);
  private suceso: Event | null = null;
  readonly evento = computed(() => this.suceso);
  // La lectura local guarda solo ids; el nombre es de la sesión activa.
  readonly nombre = computed(() => this.acceso.sesion()?.perfil.usuario.nombre ?? '');
  readonly correo = computed(() => this.acceso.sesion()?.perfil.usuario.correo ?? '');

  abrir(evento: Event): void {
    this.suceso = evento;
    this.abierto.set(true);
  }
}
