import { Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IonInput, IonTextarea } from '@ionic/angular';
import { SelectorClienteComponent } from './selector-cliente.component.js';
import type { ClienteOpcion } from './cotizacion-cabecera.component.js';
import type { FormularioCabeceraPedido } from './cabecera-pedido.js';

@Component({
  selector: 'nu-pedido-cabecera',
  imports: [ReactiveFormsModule, SelectorClienteComponent, IonInput, IonTextarea],
  template: `<section [formGroup]="formulario()" aria-labelledby="datos-pedido">
    <h2 id="datos-pedido">Datos del pedido</h2>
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
  elegirCliente(id: string) {
    const c = this.formulario().controls.cliente_id;
    c.setValue(id);
    c.markAsDirty();
    c.markAsTouched();
  }
}
