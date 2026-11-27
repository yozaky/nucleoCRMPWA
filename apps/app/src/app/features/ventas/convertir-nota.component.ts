import { Component, input, output, signal } from '@angular/core';
import { IonAlert, IonButton, IonIcon } from '@ionic/angular';
@Component({
  selector: 'nu-convertir-nota',
  imports: [IonAlert, IonButton, IonIcon],
  template: `<section class="tarjeta-conversion" aria-label="Preparar nota de venta">
    <div class="cabecera">
      <span class="icono" aria-hidden="true"><ion-icon name="receipt-outline" /></span>
      <div>
        <h3>Pasar a nota de venta sin recapturar</h3>
        <p class="ayuda">Conserva cliente, productos y precios en un clic.</p>
      </div>
    </div>
    <div class="seg-pago" role="group" aria-label="Condición de pago de la nota">
      <button
        type="button"
        [attr.aria-pressed]="condicion() === 'contado'"
        [disabled]="deshabilitado()"
        (click)="condicion.set('contado')"
      >
        Contado
      </button>
      <button
        type="button"
        [attr.aria-pressed]="condicion() === 'credito'"
        [disabled]="deshabilitado()"
        (click)="condicion.set('credito')"
      >
        Crédito
      </button>
    </div>
    <ion-button [disabled]="deshabilitado()" (click)="confirmar.set(true)">
      <ion-icon slot="start" name="receipt-outline" aria-hidden="true" />
      Crear nota de venta
    </ion-button>
    <ion-alert
      [isOpen]="confirmar()"
      header="Crear nota de venta"
      message="Se creará un borrador con el cliente y los productos acordados. Revisa la fecha y emítelo para registrar el saldo y la salida de inventario."
      [buttons]="botones"
      (didDismiss)="confirmar.set(false)"
    />
  </section>`,
  styles: `
    .tarjeta-conversion {
      display: grid;
      gap: 12px;
      max-width: 28rem;
      margin-block: var(--nu-space-16);
      padding: 16px 18px;
      border-radius: var(--oui-r);
      background: var(--nu-primary-soft);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 35%, var(--nu-borde-suave));
      box-shadow: var(--nu-sombra-suave);
    }
    .cabecera {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .icono {
      display: inline-grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      border-radius: 12px;
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      font-size: 18px;
      flex-shrink: 0;
    }
    h3 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
      color: var(--nu-text);
    }
    .ayuda {
      margin: 2px 0 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .seg-pago {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
    }
    .seg-pago button {
      min-height: 40px;
      padding: 0 12px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text-muted);
      font: inherit;
      font-size: var(--nu-font-14);
      font-weight: 500;
      cursor: pointer;
    }
    .seg-pago button[aria-pressed='true'] {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      font-weight: 600;
    }
    ion-button {
      justify-self: start;
      margin: 0;
    }
  `,
})
export class ConvertirNotaComponent {
  readonly deshabilitado = input(false);
  readonly convertir = output<'contado' | 'credito'>();
  readonly condicion = signal<'contado' | 'credito'>('contado');
  readonly confirmar = signal(false);
  readonly botones = [
    { text: 'Volver', role: 'cancel' },
    {
      text: 'Crear nota de venta',
      role: 'confirm',
      handler: () => {
        if (!this.deshabilitado()) this.convertir.emit(this.condicion());
      },
    },
  ];
}
