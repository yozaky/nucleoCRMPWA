import { Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IonInput, IonSelect, IonSelectOption, IonTextarea } from '@ionic/angular';
import type { ClienteOpcion } from './cotizacion-cabecera.component.js';
import type { FormularioCabeceraPedido } from './cabecera-pedido.js';

@Component({
  selector: 'nu-pedido-cabecera',
  imports: [ReactiveFormsModule, IonInput, IonSelect, IonSelectOption, IonTextarea],
  template: `<section [formGroup]="formulario()" aria-labelledby="datos-pedido">
    <h2 id="datos-pedido">Datos del pedido</h2>
    <ion-input
      label="Buscar cliente"
      labelPlacement="stacked"
      fill="outline"
      type="search"
      placeholder="Nombre o teléfono"
      autocomplete="off"
      [maxlength]="120"
      [debounce]="250"
      [disabled]="formulario().disabled"
      (ionInput)="buscar($event)"
    />
    <ion-select
      label="Cliente"
      labelPlacement="stacked"
      fill="outline"
      interface="popover"
      formControlName="cliente_id"
      errorText="Elige un cliente."
    >
      @for (c of clientes(); track c.id) {
        <ion-select-option [value]="c.id">{{ c.nombre }}</ion-select-option>
      }
    </ion-select>
    @if (cargandoClientes()) {
      <p role="status">Buscando clientes…</p>
    } @else if (!clientes().length) {
      <p class="ayuda">Busca un cliente guardado antes de preparar un pedido.</p>
    }
    @if (errorClientes()) {
      <p role="alert">{{ errorClientes() }}</p>
    }
    <div class="fechas">
      <ion-input
        label="Fecha de pedido"
        labelPlacement="stacked"
        fill="outline"
        type="date"
        formControlName="fecha_pedido"
        errorText="Revisa la fecha de pedido."
      /><ion-input
        label="Entrega estimada"
        labelPlacement="stacked"
        fill="outline"
        type="date"
        formControlName="entrega_estimada"
        helperText="Opcional. Fecha acordada con el cliente."
        errorText="Revisa la fecha de entrega."
      />
    </div>
    @if (
      formulario().hasError('entrega') &&
      (formulario().controls.entrega_estimada.touched || formulario().controls.fecha_pedido.touched)
    ) {
      <p role="alert">La entrega debe ser igual o posterior a la fecha de pedido.</p>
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
  styles: `
    :host {
      display: block;
    }
    section {
      display: grid;
      gap: var(--nu-space-16);
    }
    h2 {
      font-size: var(--nu-font-20);
      font-weight: 600;
      margin: var(--nu-space-24) 0 var(--nu-space-8);
    }
    .fechas {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--nu-space-12);
    }
    ion-input,
    ion-select,
    ion-textarea {
      min-width: 0;
      min-height: 48px;
      --border-radius: var(--nu-radius-control);
    }
    p {
      margin: 0;
    }
    .ayuda {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    @media (max-width: 575px) {
      .fechas {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class PedidoCabeceraComponent {
  readonly formulario = input.required<FormularioCabeceraPedido>();
  readonly clientes = input.required<readonly ClienteOpcion[]>();
  readonly cargandoClientes = input(false);
  readonly errorClientes = input('');
  readonly buscarCliente = output<string>();
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.buscarCliente.emit(e.detail.value ?? '');
  }
}
