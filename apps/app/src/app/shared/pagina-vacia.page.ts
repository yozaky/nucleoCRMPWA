import { Component, input } from '@angular/core';
import { IonContent } from '@ionic/angular';

@Component({
  selector: 'nu-pagina-vacia',
  standalone: true,
  imports: [IonContent],
  template: `<ion-content
    ><main class="p-6">
      <h1 class="m-0 text-3xl leading-tight text-nu-text">{{ titulo() }}</h1>
    </main></ion-content
  >`,
})
export class PaginaVaciaPage {
  readonly titulo = input.required<string>();
}
