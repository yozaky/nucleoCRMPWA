import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet, IonToast } from '@ionic/angular';
import { AvisosService } from './core/avisos.service.js';

@Component({
  selector: 'nu-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet, IonToast],
  template: `<ion-app>
    <ion-router-outlet></ion-router-outlet>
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
