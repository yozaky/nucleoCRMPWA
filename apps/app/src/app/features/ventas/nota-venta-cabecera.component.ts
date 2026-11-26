import { Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IonInput, IonSelect, IonSelectOption, IonTextarea } from '@ionic/angular';
import { SelectorClienteComponent } from './selector-cliente.component.js';
import { AyudaContextualComponent } from '../../shared/ayuda-contextual.component.js';
import type { ClienteOpcion } from './cotizacion-cabecera.component.js';
import type { FormularioCabeceraNota } from './cabecera-nota.js';

@Component({
  selector: 'nu-nota-venta-cabecera',
  imports: [
    ReactiveFormsModule,
    SelectorClienteComponent,
    AyudaContextualComponent,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonTextarea,
  ],
  template: `<section [formGroup]="formulario()" aria-labelledby="datos-nota">
    <h2 id="datos-nota">Datos de la nota de venta</h2>
    <nu-selector-cliente
      [clientes]="clientes()"
      [cargando]="cargandoClientes()"
      [error]="errorClientes()"
      [deshabilitado]="formulario().disabled"
      [seleccionadoId]="formulario().controls.cliente_id.value || null"
      (buscar)="buscarCliente.emit($event)"
      (seleccionar)="elegirCliente($event)"
    />
    @if (formulario().controls.cliente_id.touched && formulario().controls.cliente_id.invalid) {
      <p role="alert">Elige un cliente.</p>
    }
    <div class="fechas">
      <ion-input
        label="Fecha de emisión"
        labelPlacement="stacked"
        fill="outline"
        type="date"
        formControlName="fecha_emision"
        errorText="Revisa la fecha de emisión."
      />
      <div class="campo-condicion">
        <ion-select
          label="Condición de pago"
          labelPlacement="stacked"
          fill="outline"
          interface="popover"
          formControlName="condicion_pago"
          errorText="Elige la condición de pago."
          ><ion-select-option value="contado">Contado</ion-select-option
          ><ion-select-option value="credito">Crédito</ion-select-option></ion-select
        >
        <nu-ayuda-contextual
          id="ayuda-condicion-pago"
          titulo="Condición de pago"
          texto="Contado: el pago se espera al entregar. Crédito: el vencimiento se calcula con los días de crédito guardados del cliente."
        />
      </div>
    </div>
    @if (formulario().controls.condicion_pago.value === 'credito') {
      <p class="ayuda">
        El vencimiento usará los días de crédito guardados para el cliente al emitir la nota.
      </p>
    }
    <ion-textarea
      label="Notas"
      labelPlacement="stacked"
      fill="outline"
      [autoGrow]="true"
      [rows]="3"
      [maxlength]="10000"
      formControlName="notas"
      helperText="Indicaciones de entrega. No captures datos sensibles."
    />
  </section>`,
  styleUrl: './cabecera-documento.css',
})
export class NotaVentaCabeceraComponent {
  readonly formulario = input.required<FormularioCabeceraNota>();
  readonly clientes = input.required<readonly ClienteOpcion[]>();
  readonly cargandoClientes = input(false);
  readonly errorClientes = input('');
  readonly buscarCliente = output<string>();
  elegirCliente(id: string) {
    const c = this.formulario().controls.cliente_id;
    c.setValue(id);
    c.markAsDirty();
    c.markAsTouched();
  }
}
