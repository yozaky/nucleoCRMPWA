import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { normalizarErrorApi } from '../core/api-error.js';
import { AvisosService } from '../core/avisos.service.js';
import { SessionService } from '../core/session.service.js';
import { AccesoService } from '../core/acceso.service.js';

@Component({
  selector: 'nu-cerrar-sesion',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <ion-button fill="outline" [disabled]="cerrando()" (click)="cerrar()">
      <ion-icon slot="start" name="log-out-outline" aria-hidden="true" />
      {{ cerrando() ? 'Cerrando sesión…' : 'Cerrar sesión' }}
    </ion-button>
  `,
  styles: `
    :host {
      display: block;
      margin-block-start: var(--nu-space-24);
    }
    :host(.en-lateral),
    :host(.en-menu) {
      margin-block-start: 0;
    }
    ion-button {
      margin: 0;
    }
    :host(.en-lateral) ion-button,
    :host(.en-menu) ion-button {
      inline-size: 100%;
      --border-color: var(--nu-borde-suave);
      --color: var(--nu-danger);
      --background-hover: color-mix(in srgb, var(--nu-danger) 10%, transparent);
      font-size: var(--nu-font-14);
    }
    :host(.en-lateral) ion-button {
      --border-width: 0;
      --color: var(--nu-text-muted);
      --padding-start: 12px;
      min-height: 44px;
    }
    :host(.en-lateral) ion-button::part(native) {
      justify-content: flex-start;
    }
    ion-icon {
      inline-size: 18px;
      block-size: 18px;
    }
  `,
})
export class CerrarSesionComponent {
  private readonly sesion = inject(SessionService);
  private readonly acceso = inject(AccesoService);
  private readonly avisos = inject(AvisosService);
  private readonly router = inject(Router);
  readonly cerrando = signal(false);

  async cerrar(): Promise<void> {
    if (this.cerrando()) return;
    this.cerrando.set(true);
    try {
      await this.sesion.cerrar();
      await this.router.navigateByUrl('/acceso', { replaceUrl: true });
    } catch (error) {
      this.avisos.mostrar(await normalizarErrorApi(error));
      if (!this.sesion.tokenActual() && !this.acceso.local())
        await this.router.navigateByUrl('/acceso', { replaceUrl: true });
    } finally {
      this.cerrando.set(false);
    }
  }
}
