import { Component, input } from '@angular/core';
import type { TotalesDocumento } from 'shared';
import { ImporteComponent } from '../../shared/importe.component.js';
@Component({
  selector: 'nu-totales-cotizacion',
  imports: [ImporteComponent],
  template: `<dl [attr.aria-label]="etiqueta()">
    <div>
      <dt>Subtotal</dt>
      <dd><nu-importe [monto]="totales().subtotal" /></dd>
    </div>
    <div>
      <dt>IVA</dt>
      <dd><nu-importe [monto]="totales().impuestos_total" /></dd>
    </div>
    <div class="total">
      <dt>Total</dt>
      <dd><nu-importe [monto]="totales().total" /></dd>
    </div>
    <div class="ayuda">
      <dt>Descuento incluido</dt>
      <dd><nu-importe [monto]="totales().descuento_total" /></dd>
    </div>
  </dl>`,
  styles: `
    :host {
      display: block;
    }
    dl {
      margin: var(--nu-space-24) 0 0 auto;
      max-width: 24rem;
    }
    dl > div {
      display: flex;
      justify-content: space-between;
      gap: var(--nu-space-16);
      padding-block: var(--nu-space-8);
    }
    dd {
      margin: 0;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .total {
      border-top: 1px solid var(--nu-border);
      font-size: var(--nu-font-20);
      font-weight: 600;
    }
    .ayuda {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
  `,
})
export class TotalesCotizacionComponent {
  readonly etiqueta = input('Totales de cotización');
  readonly totales = input.required<TotalesDocumento>();
}
