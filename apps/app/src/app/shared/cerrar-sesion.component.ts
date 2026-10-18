import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { normalizarErrorApi } from '../core/api-error.js';
import { AvisosService } from '../core/avisos.service.js';
import { SessionService } from '../core/session.service.js';
import { AccesoService } from '../core/acceso.service.js';

@Component({
  selector: 'nu-cerrar-sesion',
  standalone: true,
  imports: [IonButton],
  template: `
    <ion-button fill="outline" [disabled]="cerrando()" (click)="cerrar()">
      {{ cerrando() ? 'Cerrando sesión…' : 'Cerrar sesión' }}
    </ion-button>
  `,
  styles: `
    :host {
      display: block;
      margin-block-start: var(--nu-space-24);
    }
    ion-button {
      margin: 0;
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
