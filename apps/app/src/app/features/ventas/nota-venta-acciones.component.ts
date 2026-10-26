import { Component, computed, input, model, output, signal } from '@angular/core';
import { IonAlert, IonButton, IonTextarea } from '@ionic/angular';

@Component({
  selector: 'nu-nota-venta-acciones',
  imports: [IonAlert, IonButton, IonTextarea],
  template: `
    @if (puedeEmitir()) {
      <ion-button [disabled]="ocupado() || bloqueado()" (click)="accion.set('emitir')">
        {{ reintento() ? 'Reintentar emisión' : 'Emitir nota de venta' }}
      </ion-button>
      @if (reintento()) {
        <p role="status">
          No se recibió la respuesta. Reintenta para comprobar la misma emisión sin repetir la
          venta.
        </p>
      }
    }
    @if (puedeCancelar()) {
      <section aria-labelledby="cancelar-nota">
        <h2 id="cancelar-nota">Cancelar nota de venta</h2>
        <ion-textarea
          label="Motivo de cancelación"
          labelPlacement="stacked"
          fill="outline"
          [rows]="2"
          [maxlength]="1000"
          [value]="motivo()"
          [disabled]="ocupado() || bloqueado()"
          (ionInput)="motivo.set($event.detail.value ?? '')"
        />
        <ion-button
          color="danger"
          fill="outline"
          [disabled]="ocupado() || bloqueado() || !motivo().trim()"
          (click)="accion.set('cancelar')"
          >Cancelar nota de venta</ion-button
        >
      </section>
    }
    @if (ocupado()) {
      <p role="status">Guardando cambios…</p>
    }
    <ion-alert
      [isOpen]="!!accion()"
      [header]="accion() === 'emitir' ? 'Emitir nota de venta' : 'Cancelar nota de venta'"
      [message]="
        accion() === 'emitir'
          ? enCola()
            ? 'La emisión se guardará en este dispositivo y se enviará cuando haya internet. El servidor confirmará el saldo y las existencias. Ya no podrás editar las partidas.'
            : 'Se registrará la venta, aumentará el saldo del cliente y saldrán las existencias de los productos con inventario. Ya no podrás editar las partidas.'
          : 'Se quitará el saldo de esta nota y se devolverán sus existencias al inventario. Se conservarán el documento y el motivo.'
      "
      [buttons]="botones()"
      (didDismiss)="accion.set(null)"
    />
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      font-size: var(--nu-font-20);
      font-weight: 600;
    }
    p {
      color: var(--nu-text-muted);
    }
    ion-button {
      margin: var(--nu-space-8) 0;
    }
  `,
})
export class NotaVentaAccionesComponent {
  readonly puedeEmitir = input(false);
  readonly enCola = input(false);
  readonly puedeCancelar = input(false);
  readonly ocupado = input(false);
  readonly bloqueado = input(false);
  readonly reintento = input(false);
  readonly emitir = output<void>();
  readonly cancelar = output<string>();
  readonly motivo = model('');
  readonly accion = signal<'emitir' | 'cancelar' | null>(null);
  readonly botones = computed(() => [
    { text: 'Volver', role: 'cancel' },
    {
      text: this.accion() === 'emitir' ? 'Emitir nota de venta' : 'Cancelar nota de venta',
      role: this.accion() === 'cancelar' ? 'destructive' : 'confirm',
      handler: () => {
        if (this.ocupado() || this.bloqueado()) return;
        if (this.accion() === 'emitir' && this.puedeEmitir()) this.emitir.emit();
        if (this.accion() === 'cancelar' && this.puedeCancelar() && this.motivo().trim())
          this.cancelar.emit(this.motivo().trim());
      },
    },
  ]);
}
