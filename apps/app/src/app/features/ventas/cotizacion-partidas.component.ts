import { Component, computed, effect, input, output, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import {
  IonAlert,
  IonButton,
  IonInput,
  IonSelect,
  IonSelectOption,
  type AlertButton,
} from '@ionic/angular';
import { calcularPartida, calcularTotales, type MonedaNegocio } from 'shared';
import { ImporteComponent } from '../../shared/importe.component.js';
import { TotalesCotizacionComponent } from './totales-cotizacion.component.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import {
  entradaPartidas,
  type FormularioPartida,
  type FormularioPartidas,
} from './partidas-borrador.js';
@Component({
  selector: 'nu-cotizacion-partidas',
  imports: [
    ReactiveFormsModule,
    IonButton,
    IonAlert,
    IonInput,
    IonSelect,
    IonSelectOption,
    ImporteComponent,
    TotalesCotizacionComponent,
    CampoComponent,
    ControlCampoDirective,
  ],
  templateUrl: './cotizacion-partidas.component.html',
  styleUrl: './cotizacion-partidas.component.css',
})
export class CotizacionPartidasComponent {
  readonly etiquetaTotales = input('Totales de cotización');
  readonly formulario = input.required<FormularioPartidas>();
  readonly moneda = input<MonedaNegocio | undefined>();
  readonly elegirProducto = output<void>();
  readonly porQuitar = signal<FormularioPartida | null>(null);
  readonly botonesQuitar: AlertButton[] = [
    { text: 'Conservar producto', role: 'cancel' },
    { text: 'Quitar producto', role: 'destructive', handler: () => this.confirmarQuitar() },
  ];
  private readonly revision = signal(0);
  readonly totales = computed(() => {
    this.revision();
    const f = this.formulario();
    if (f.invalid || !f.length) return null;
    try {
      return calcularTotales(entradaPartidas(f));
    } catch {
      return null;
    }
  });
  constructor() {
    effect((limpiar) => {
      const s = this.formulario().valueChanges.subscribe(() => this.revision.update((n) => n + 1));
      limpiar(() => s.unsubscribe());
    });
  }
  quitar(i: number) {
    const f = this.formulario();
    if (f.enabled && f.length > 1 && f.at(i)) this.porQuitar.set(f.at(i));
  }
  private confirmarQuitar() {
    const f = this.formulario(),
      p = this.porQuitar();
    const i = p ? f.controls.indexOf(p) : -1;
    if (f.enabled && f.length > 1 && i >= 0) {
      f.removeAt(i);
      f.markAsDirty();
    }
    this.porQuitar.set(null);
  }
  iva(p: FormularioPartida) {
    return p.controls.exento.value ? 'exento' : p.controls.tasa_impuesto.value;
  }
  cambiarIva(p: FormularioPartida, e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (
      p.enabled &&
      typeof v === 'string' &&
      ['0.1600', '0.0800', '0.0000', 'exento'].includes(v)
    ) {
      p.patchValue({
        tasa_impuesto: v === 'exento' ? '0.0000' : v,
        exento: v === 'exento',
        impuesto_id: null,
      });
      p.markAsDirty();
    }
  }
  total(p: FormularioPartida) {
    this.revision();
    try {
      return p.valid || p.disabled ? calcularPartida(p.getRawValue()).total_partida : null;
    } catch {
      return null;
    }
  }
}
