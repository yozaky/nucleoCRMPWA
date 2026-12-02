import { Component, input } from '@angular/core';
import type { MonedaNegocio, TotalesDocumento } from 'shared';
import { ImporteComponent } from '../../shared/importe.component.js';
import { AyudaContextualComponent } from '../../shared/ayuda-contextual.component.js';

@Component({
  selector: 'nu-totales-cotizacion',
  imports: [ImporteComponent, AyudaContextualComponent],
  template: `<dl [attr.aria-label]="etiqueta()">
    <div>
      <dt>Subtotal</dt>
      <dd><nu-importe [monto]="totales().subtotal" [moneda]="moneda()" /></dd>
    </div>
    <div>
      <dt class="etiqueta-con-ayuda">
        <span>IVA</span>
        <nu-ayuda-contextual
          id="ayuda-totales-iva"
          titulo="Cálculo de IVA"
          texto="Calculado por producto según la tasa seleccionada: 16 %, 8 % (fronterizo), 0 % o exento. Si el precio del producto ya incluye IVA, el desglose es automático."
        />
      </dt>
      <dd><nu-importe [monto]="totales().impuestos_total" [moneda]="moneda()" /></dd>
    </div>
    <div class="ayuda">
      <dt>Descuento incluido</dt>
      <dd><nu-importe [monto]="totales().descuento_total" [moneda]="moneda()" /></dd>
    </div>
    <div class="total">
      <dt>Total</dt>
      <dd><nu-importe [monto]="totales().total" [moneda]="moneda()" /></dd>
    </div>
  </dl>`,
  styles: `
    :host {
      display: block;
    }
    dl {
      margin: var(--nu-totales-margen, var(--nu-space-24) 0 0 auto);
      max-width: var(--nu-totales-ancho, 28rem);
      padding: var(--nu-totales-relleno, 12px 16px);
      border-radius: 8px;
      background: var(--nu-totales-fondo, var(--nu-primary-soft));
    }
    dl > div {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--nu-space-16);
      padding-block: var(--nu-space-8);
    }
    dt.etiqueta-con-ayuda {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-4);
    }
    dd {
      margin: 0;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .total {
      color: var(--nu-primary);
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
  readonly moneda = input<MonedaNegocio | undefined>();
}
