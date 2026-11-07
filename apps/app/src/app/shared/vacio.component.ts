import { Component, input, output } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';

@Component({
  selector: 'nu-vacio',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <ion-icon [name]="icono()" aria-hidden="true" />
    <p class="mensaje">{{ mensaje() }}</p>
    @if (descripcion()) {
      <p class="descripcion">{{ descripcion() }}</p>
    }
    @if (accion()) {
      <ion-button fill="outline" (click)="accionElegida.emit()">{{ accion() }}</ion-button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding-block: var(--nu-space-32);
      padding-inline: var(--nu-space-16);
      max-width: 480px;
      margin-inline: auto;
    }
    ion-icon {
      width: 32px;
      height: 32px;
      color: var(--nu-text-muted);
      margin-bottom: var(--nu-space-8);
    }
    .mensaje {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-text);
    }
    .descripcion {
      margin-block: var(--nu-space-8) var(--nu-space-16);
      font-size: var(--nu-font-14);
      line-height: 1.45;
      color: var(--nu-text-muted);
    }
    ion-button {
      margin-top: var(--nu-space-8);
    }
  `,
})
export class VacioComponent {
  readonly mensaje = input.required<string>();
  readonly descripcion = input<string>('');
  readonly accion = input<string>('');
  readonly icono = input<string>('document-text-outline');
  readonly accionElegida = output<void>();
}
