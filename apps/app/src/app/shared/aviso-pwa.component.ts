import { Component, inject, input } from '@angular/core';
import { IonToast } from '@ionic/angular/ion-toast';
import { ActualizacionPwaService } from '../core/actualizacion-pwa.service.js';

@Component({
  selector: 'nu-aviso-pwa',
  imports: [IonToast],
  template: `
    @for (aviso of actualizacion.avisos(); track aviso.id) {
      <ion-toast
        [isOpen]="!suspendido()"
        [message]="aviso.mensaje"
        [duration]="0"
        [buttons]="botones"
        position="top"
        layout="stacked"
        cssClass="nu-aviso"
        (didDismiss)="cerrar(aviso.id)"
      />
    }
  `,
})
export class AvisoPwaComponent {
  readonly actualizacion = inject(ActualizacionPwaService);
  readonly suspendido = input(false);
  readonly botones = [
    { text: 'Más tarde', role: 'cancel' },
    {
      text: 'Recargar',
      handler: () => {
        void this.actualizacion.recargar();
        return false;
      },
    },
  ];
  cerrar(id: number): void {
    if (!this.suspendido()) this.actualizacion.posponer(id);
  }
}
