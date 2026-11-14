import { Component, effect, inject } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { IonButton } from '@ionic/angular/ion-button';
import { InstalacionPwaService } from '../core/instalacion-pwa.service.js';

/**
 * Botón "Instalar Núcleo" que abre un diálogo con las instrucciones o el
 * aviso de instalación. Sustituye a la sección informativa fija: ahora el
 * contenido solo aparece al pedirlo. Lo usan el acceso y la página Más.
 */
@Component({
  selector: 'nu-instalar-pwa',
  imports: [IonButton],
  template: `
    @if (pwa.iphone() || pwa.puedeInstalar()) {
      <ion-button fill="clear" (click)="abrir()">Instalar Núcleo</ion-button>
    }
  `,
  styles: `
    ion-button {
      margin: 0;
    }
  `,
})
export class InstalarPwaComponent {
  private readonly alertas = inject(AlertController);
  private readonly toasts = inject(ToastController);
  readonly pwa = inject(InstalacionPwaService);

  constructor() {
    // El resultado del intento de instalación se informa con un toast.
    effect(() => {
      const aviso = this.pwa.aviso();
      if (aviso) void this.mostrarAviso(aviso);
    });
  }

  async abrir(): Promise<void> {
    const mensaje = this.pwa.iphone()
      ? [
          'Para instalar Núcleo en iPhone:',
          '1. Abre esta página en Safari y toca Compartir en el menú de la página.',
          '2. Elige Agregar a pantalla de inicio.',
          '3. Si aparece Abrir como app, actívalo y toca Agregar.',
        ].join('\n')
      : 'Núcleo se puede instalar en este dispositivo: se abre desde la pantalla de inicio como una app, con la misma cuenta y tus mismos datos.';
    const alerta = await this.alertas.create({
      header: 'Núcleo en tu dispositivo',
      message: mensaje,
      buttons: this.pwa.puedeInstalar()
        ? [
            { text: 'Después', role: 'cancel' },
            { text: 'Instalar', handler: () => void this.pwa.instalar() },
          ]
        : [{ text: 'Entendido', role: 'cancel' }],
    });
    await alerta.present();
  }

  private async mostrarAviso(aviso: string): Promise<void> {
    const toast = await this.toasts.create({
      message: aviso,
      duration: 5000,
      position: 'bottom',
      buttons: [{ text: 'Cerrar', role: 'cancel' }],
    });
    await toast.present();
  }
}
