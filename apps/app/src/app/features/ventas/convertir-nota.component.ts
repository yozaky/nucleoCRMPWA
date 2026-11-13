import { Component, input, output, signal } from '@angular/core';
import { IonAlert, IonButton, IonSelect, IonSelectOption } from '@ionic/angular';
@Component({
  selector: 'nu-convertir-nota',
  imports: [IonAlert, IonButton, IonSelect, IonSelectOption],
  template: `<section aria-label="Preparar nota de venta">
    <ion-select
      label="Condición de pago de la nota"
      labelPlacement="stacked"
      fill="outline"
      interface="popover"
      [disabled]="deshabilitado()"
      [value]="condicion()"
      (ionChange)="elegir($event)"
    >
      <ion-select-option value="contado">Contado</ion-select-option
      ><ion-select-option value="credito">Crédito</ion-select-option>
    </ion-select>
    <ion-button fill="outline" [disabled]="deshabilitado()" (click)="confirmar.set(true)"
      >Crear nota de venta</ion-button
    >
    <ion-alert
      [isOpen]="confirmar()"
      header="Crear nota de venta"
      message="Se creará un borrador con el cliente y los productos acordados. Revisa la fecha y emítelo para registrar el saldo y la salida de inventario."
      [buttons]="botones"
      (didDismiss)="confirmar.set(false)"
    />
  </section>`,
  styles: `
    section {
      display: grid;
      gap: var(--nu-space-12);
      max-width: 28rem;
      margin-block: var(--nu-space-16);
    }
    ion-button {
      justify-self: start;
      margin: 0;
    }
    ion-select {
      min-height: 48px;
      --border-radius: var(--nu-radius-control);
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
  elegir(e: CustomEvent<{ value: unknown }>) {
    if (e.detail.value === 'contado' || e.detail.value === 'credito')
      this.condicion.set(e.detail.value);
  }
}
