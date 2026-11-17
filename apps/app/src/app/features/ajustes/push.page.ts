import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { PushPreferenciasService } from './push-preferencias.service.js';
@Component({
  selector: 'nu-push-ajustes',
  imports: [IonButton, IonContent, RouterLink],
  template: `<ion-content
    ><main [attr.aria-busy]="push.cargando()">
      <a routerLink="/ajustes" (click)="$any($event.currentTarget).blur()">Volver a Ajustes</a>
      <h1>Avisos del dispositivo</h1>
      <p>Recibe un aviso cuando haya pendientes por revisar en Núcleo.</p>
      <p>Los avisos no muestran nombres, saldos ni documentos. Al tocarlos se abre tu bandeja.</p>
      @if (push.cargando()) {
        <p role="status">Comprobando avisos…</p>
      } @else {
        <p class="estado" role="status">
          {{ push.activa() ? 'Activos en este dispositivo' : 'Desactivados en este dispositivo' }}
        </p>
      }
      @if (push.aviso()) {
        <p class="ayuda" role="status">{{ push.aviso() }}</p>
      }
      @if (push.error()) {
        <p role="alert">{{ push.error() }}</p>
      }
      <div class="acciones">
        @if (push.activa()) {
          <ion-button
            fill="outline"
            (click)="push.desactivar()"
            [disabled]="push.cargando() || !red.enLinea()"
            >Desactivar avisos</ion-button
          >
        } @else {
          <ion-button
            (click)="push.activar()"
            [disabled]="push.cargando() || !push.disponible() || push.bloqueada() || !red.enLinea()"
            >Activar avisos</ion-button
          >
        }
        <ion-button
          fill="outline"
          (click)="push.cargar()"
          [disabled]="push.cargando() || !red.enLinea()"
          >Comprobar estado</ion-button
        >
        <ion-button
          fill="outline"
          (click)="push.probar()"
          [disabled]="push.cargando() || !red.enLinea()"
          >Probar notificación</ion-button
        >
      </div>
      <p class="ayuda">
        La activación pide permiso al dispositivo. Puedes desactivar los avisos cuando quieras.
      </p>
      @if (!push.nativo) {
        <p class="ayuda">
          En iPhone, instala Núcleo en la pantalla de inicio antes de activar los avisos.
        </p>
      }
      @if (acceso.permite({ consulta: true })) {
        <a routerLink="/notificaciones" (click)="$any($event.currentTarget).blur()"
          >Abrir bandeja de notificaciones</a
        >
      }
    </main></ion-content
  >`,
  styles: `
    :host {
      display: block;
    }
    main {
      max-width: 48rem;
      padding: 24px;
    }
    h1 {
      font-size: var(--nu-font-30);
      font-weight: var(--nu-font-semibold);
      line-height: 1.25;
      margin: 16px 0 24px;
    }
    p {
      line-height: 1.45;
      margin: 0 0 16px;
    }
    .ayuda {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .estado {
      border-block: 1px solid var(--nu-border);
      padding-block: 16px;
      font-weight: var(--nu-font-semibold);
    }
    .acciones {
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
      margin-block: 24px;
    }
    a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    ion-button {
      min-height: 44px;
      margin: 0;
      --box-shadow: none;
    }
    [role='alert'] {
      color: var(--nu-danger);
    }
    @media (max-width: 575px) {
      main {
        padding: 16px;
      }
    }
  `,
})
export class PushPage {
  readonly push = inject(PushPreferenciasService);
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly visible = signal(false);
  constructor() {
    effect(() => {
      const visible = this.visible();
      this.acceso.sesion();
      this.acceso.local();
      this.red.enLinea();
      if (visible) void this.push.cargar();
      else this.push.cancelar();
    });
    inject(DestroyRef).onDestroy(() => this.push.cancelar());
  }
  ionViewWillEnter() {
    this.visible.set(true);
  }
  ionViewWillLeave() {
    this.visible.set(false);
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }
}
