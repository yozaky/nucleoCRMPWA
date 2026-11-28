import { Component, signal } from '@angular/core';
import { IonContent } from '@ionic/angular';
import { ResumenMesPanelComponent } from './resumen-mes-panel.component.js';

@Component({
  selector: 'nu-panel',
  imports: [IonContent, ResumenMesPanelComponent],
  template: `<ion-content>
    <nu-resumen-mes-panel [activo]="visible()" [encabezadoCompacto]="false" />
  </ion-content>`,
})
export class PanelPage {
  readonly visible = signal(false);

  ionViewWillEnter() {
    this.visible.set(true);
  }

  ionViewWillLeave() {
    this.visible.set(false);
  }
}
