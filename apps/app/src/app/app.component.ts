import { Component, inject } from '@angular/core';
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
}
