import { Component, input, output } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';

@Component({
  selector: 'nu-vacio',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <ion-icon [name]="icono()" aria-hidden="true" />
    <p>{{ mensaje() }}</p>
    @if (accion()) {
      <ion-button fill="outline" (click)="accionElegida.emit()">{{ accion() }}</ion-button>
    }
  `,
  styles: `
    :host {
      display: block;
      padding-block: var(--nu-space-24);
    }
    ion-icon {
      width: 32px;
      height: 32px;
      color: var(--nu-text-muted);
    }
    p {
      margin-block: var(--nu-space-8) var(--nu-space-12);
    }
    ion-button {
      margin: 0;
    }
  `,
})
export class VacioComponent {
  readonly mensaje = input.required<string>();
  readonly accion = input('');
  readonly icono = input<'people-outline' | 'cube-outline' | 'document-text-outline'>(
    'document-text-outline',
  );
  readonly accionElegida = output<void>();
}
