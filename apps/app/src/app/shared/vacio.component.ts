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
      padding: 36px 28px;
      max-width: 520px;
      width: 100%;
      margin: 16px auto;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-panel);
      box-shadow: var(--nu-elevacion-panel);
    }
    ion-icon {
      width: 28px;
      height: 28px;
      padding: 14px;
      border-radius: 16px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      margin-bottom: 14px;
      box-shadow: var(--nu-sombra-suave);
    }
    .mensaje {
      margin: 0;
      font-size: var(--nu-font-18);
      font-weight: var(--nu-font-semibold);
      letter-spacing: -0.015em;
      color: var(--nu-text);
    }
    .descripcion {
      margin-block: 8px 16px;
      font-size: var(--nu-font-14);
      line-height: 1.5;
      color: var(--nu-text-muted);
      max-width: 40ch;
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
