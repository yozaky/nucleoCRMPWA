import { Component, computed, input } from '@angular/core';
import { formatearImporte, type MonedaNegocio } from 'shared';

@Component({
  selector: 'nu-importe',
  standalone: true,
  template: '{{ texto() }}',
  host: { class: 'nu-importe', '[class.nu-negativo]': 'texto().startsWith("-")' },
  styles: ':host { display: block; }',
})
export class ImporteComponent {
  readonly monto = input.required<string>();
  readonly moneda = input<MonedaNegocio | undefined>();
  readonly texto = computed(() => formatearImporte(this.monto(), this.moneda()));
}
