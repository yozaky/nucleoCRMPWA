import { DOCUMENT } from '@angular/common';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, NavigationStart } from '@angular/router';
import { IonApp } from '@ionic/angular/ion-app';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';
import { IonToast } from '@ionic/angular/ion-toast';
import { AvisosService } from './core/avisos.service.js';
import { AvisoPwaComponent } from './shared/aviso-pwa.component.js';

@Component({
  selector: 'nu-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet, IonToast, AvisoPwaComponent],
  template: `<ion-app>
    <div class="oui-blobs" aria-hidden="true"><i></i><i></i></div>
    <ion-router-outlet></ion-router-outlet>
    <nu-aviso-pwa [suspendido]="avisos.lista().length > 0" />
    @for (aviso of avisos.lista(); track aviso.id) {
      <ion-toast
        [isOpen]="true"
        [message]="aviso.mensaje"
        [duration]="0"
        [buttons]="botonesAviso"
        position="bottom"
        cssClass="nu-aviso"
        (didDismiss)="avisos.cerrar(aviso.id)"
      ></ion-toast>
    }
  </ion-app>`,
})
export class AppComponent {
  readonly avisos = inject(AvisosService);
  readonly botonesAviso = [{ text: 'Cerrar', role: 'cancel' }];
  constructor() {
    // Ionic oculta la vista anterior con aria-hidden; si un control suyo conserva el foco,
    // el navegador lo bloquea. Se suelta el foco justo antes de cambiar de ruta.
    const documento = inject(DOCUMENT);
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((evento) => {
        if (!(evento instanceof NavigationStart)) return;
        const activo = documento.activeElement;
        if (activo instanceof HTMLElement) activo.blur();
      });
  }
}
