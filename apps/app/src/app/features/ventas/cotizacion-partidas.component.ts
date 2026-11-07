import { Component, computed, effect, input, output, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IonButton, IonInput, IonSelect, IonSelectOption, IonToggle } from '@ionic/angular';
import { calcularPartida, calcularTotales } from 'shared';
import { ImporteComponent } from '../../shared/importe.component.js';
import { TotalesCotizacionComponent } from './totales-cotizacion.component.js';
import { AyudaContextualComponent } from '../../shared/ayuda-contextual.component.js';
import {
  crearPartidaBorrador,
  entradaPartidas,
  type FormularioPartida,
  type FormularioPartidas,
} from './partidas-borrador.js';
@Component({
  selector: 'nu-cotizacion-partidas',
  imports: [
    ReactiveFormsModule,
    IonButton,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonToggle,
    ImporteComponent,
    TotalesCotizacionComponent,
    AyudaContextualComponent,
  ],
  templateUrl: './cotizacion-partidas.component.html',
  styleUrl: './cotizacion-partidas.component.css',
})
export class CotizacionPartidasComponent {
  readonly etiquetaTotales = input('Totales de cotización');
  readonly formulario = input.required<FormularioPartidas>();
  readonly elegirProducto = output<void>();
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
  agregar() {
    if (this.formulario().enabled && this.formulario().length < 100) {
      this.formulario().push(crearPartidaBorrador());
      this.formulario().markAsDirty();
    }
  }
  quitar(i: number) {
    if (this.formulario().enabled && this.formulario().length > 1) {
      this.formulario().removeAt(i);
      this.formulario().markAsDirty();
    }
  }
  libre(p: FormularioPartida) {
    if (p.enabled) {
      p.patchValue({ producto_id: null, impuesto_id: null });
      p.markAsDirty();
    }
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
