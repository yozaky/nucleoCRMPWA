import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonPopover } from '@ionic/angular';
import { AccesoService } from '../core/acceso.service.js';
import { AvatarInicialesComponent } from './avatar-iniciales.component.js';
import { CerrarSesionComponent } from './cerrar-sesion.component.js';

/** Identidad de sesión en la barra superior: iniciales, nombre y menú de cuenta. */
@Component({
  selector: 'nu-chip-usuario',
  standalone: true,
  imports: [RouterLink, IonPopover, AvatarInicialesComponent, CerrarSesionComponent],
  template: `
    @if (nombre(); as quien) {
      <button
        type="button"
        class="chip"
        (click)="abrir($event)"
        aria-haspopup="menu"
        [attr.aria-expanded]="abierto()"
        aria-label="Mi cuenta"
      >
        <nu-avatar-iniciales [nombre]="quien" />
        <span class="nombre">{{ quien }}</span>
      </button>
      <ion-popover
        [isOpen]="abierto()"
        [event]="evento()"
        (didDismiss)="abierto.set(false)"
        class="menu-cuenta"
      >
        <ng-template>
          <div class="menu" role="menu" aria-label="Mi cuenta">
            <p class="titulo">Mi cuenta</p>
            <p class="nombre">{{ nombre() }}</p>
            @if (correo()) {
              <p class="correo">{{ correo() }}</p>
            }
            <a routerLink="/ajustes" (click)="abierto.set(false)">Ajustes</a>
            <nu-cerrar-sesion />
          </div>
        </ng-template>
      </ion-popover>
    }
  `,
  styles: `
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 8px;
      background: none;
      border: 1px solid transparent;
      border-radius: 6px;
      color: var(--nu-text);
      font: inherit;
      font-size: 14px;
      cursor: pointer;
    }
    .chip:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 2px;
    }
    .nombre {
      font-weight: 500;
    }
    .menu {
      display: grid;
      gap: 8px;
      padding: 16px;
      min-width: 220px;
    }
    .titulo {
      margin: 0;
      font-size: 12px;
      color: var(--nu-text-muted);
    }
    .nombre,
    .correo {
      margin: 0;
    }
    .correo {
      font-size: 14px;
      color: var(--nu-text-muted);
      overflow-wrap: anywhere;
    }
    .menu a {
      padding: 8px 0;
      font-weight: 500;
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
