import { Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IonInput, IonTextarea } from '@ionic/angular';
import { SelectorClienteComponent, type ClienteOpcion } from './selector-cliente.component.js';
export type { ClienteOpcion };
import type { FormularioCabecera } from './cabecera-borrador.js';

@Component({
  selector: 'nu-cotizacion-cabecera',
  imports: [ReactiveFormsModule, SelectorClienteComponent, IonInput, IonTextarea],
  template: `<section [formGroup]="formulario()" aria-labelledby="datos-cotizacion">
    <h2 id="datos-cotizacion">Datos de la cotización</h2>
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
        label="Fecha de cotización"
        labelPlacement="stacked"
        fill="outline"
        type="date"
        formControlName="fecha_emision"
        errorText="Revisa la fecha de cotización."
      /><ion-input
        label="Vigencia hasta"
        labelPlacement="stacked"
        fill="outline"
        type="date"
        formControlName="vigencia_hasta"
        helperText="Opcional. Formato día/mes/año; incluye este día."
        errorText="Revisa la fecha de vigencia."
      />
    </div>
    @if (
      formulario().hasError('vigencia') &&
      (formulario().controls.vigencia_hasta.touched || formulario().controls.fecha_emision.touched)
    ) {
      <p role="alert">La vigencia debe ser igual o posterior a la fecha de cotización.</p>
    }
    <ion-textarea
      label="Condiciones"
      labelPlacement="stacked"
      fill="outline"
      [autoGrow]="true"
      [rows]="3"
      [maxlength]="10000"
      formControlName="condiciones"
      helperText="Por ejemplo: plazo de entrega y forma de pago."
    />
    <ion-textarea
      label="Notas internas"
      labelPlacement="stacked"
      fill="outline"
      [autoGrow]="true"
      [rows]="3"
      [maxlength]="10000"
      formControlName="notas_internas"
      helperText="Solo para tu negocio. No captures datos sensibles."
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
export class CotizacionCabeceraComponent {
  readonly formulario = input.required<FormularioCabecera>();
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
