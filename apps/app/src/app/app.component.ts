import { Component } from '@angular/core';
import { IonApp, IonContent } from '@ionic/angular';

@Component({
  selector: 'nu-root',
  standalone: true,
  imports: [IonApp, IonContent],
  template:
    '<ion-app><ion-content><main class="nu-inicio"><h1>Núcleo</h1></main></ion-content></ion-app>',
  styles:
    '.nu-inicio { padding: 24px; } h1 { margin: 0; font-size: 30px; line-height: 1.25; font-weight: 600; }',
})
export class AppComponent {}
