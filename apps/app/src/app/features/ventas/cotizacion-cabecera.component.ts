import { Component, input, output } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IonInput, IonSelect, IonSelectOption, IonTextarea } from '@ionic/angular';
import type { FormularioCabecera } from './cabecera-borrador.js';
export interface ClienteOpcion {
  id: string;
  nombre: string;
}
@Component({
  selector: 'nu-cotizacion-cabecera',
  imports: [ReactiveFormsModule, IonInput, IonSelect, IonSelectOption, IonTextarea],
  template: `<section [formGroup]="formulario()" aria-labelledby="datos-cotizacion">
    <h2 id="datos-cotizacion">Datos de la cotización</h2>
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
      <p class="ayuda">Busca un cliente guardado antes de cotizar.</p>
    }
    @if (errorClientes()) {
      <p role="alert">{{ errorClientes() }}</p>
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
        helperText="Opcional. Incluye este día."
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
export class CotizacionCabeceraComponent {
  readonly formulario = input.required<FormularioCabecera>();
  readonly clientes = input.required<readonly ClienteOpcion[]>();
  readonly cargandoClientes = input(false);
  readonly errorClientes = input('');
  readonly buscarCliente = output<string>();
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.buscarCliente.emit(e.detail.value ?? '');
  }
}
