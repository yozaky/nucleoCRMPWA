import { Component, input } from '@angular/core';
import { IonContent } from '@ionic/angular';

@Component({
  selector: 'nu-pagina-vacia',
  standalone: true,
  imports: [IonContent],
  template: `<ion-content
    ><main class="p-6">
      <h1>{{ titulo() }}</h1>
    </main></ion-content
  >`,
  styles: `
    h1 {
      margin: 0;
      font-size: 30px;
      line-height: 1.25;
      font-weight: 600;
    }
  `,
})
export class PaginaVaciaPage {
  readonly titulo = input.required<string>();
}
