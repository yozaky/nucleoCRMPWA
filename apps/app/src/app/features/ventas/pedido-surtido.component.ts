import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { IonAlert, IonButton, IonInput } from '@ionic/angular';
import { cantidadPendientePedido } from 'shared';
import type { PartidaPedidoVista } from './pedido-detalle.component.js';
export interface SurtidoCaptura {
  pedido_partida_id: string;
  cantidad: string;
}
@Component({
  selector: 'nu-pedido-surtido',
  imports: [ReactiveFormsModule, IonInput, IonButton, IonAlert],
  template: `<section aria-labelledby="titulo-surtido">
    <h2 id="titulo-surtido">Surtir pedido</h2>
    <form [formGroup]="formulario" (ngSubmit)="revisar()">
      @for (p of partidas(); track p.id; let i = $index) {
        <div class="partida">
          <h3>{{ p.descripcion }}</h3>
          <p class="cantidad">
            Pendiente {{ pendiente(p) }} {{ p.unidad }} · Surtido {{ p.cantidad_surtida }} de
            {{ p.cantidad }}
          </p>
          <ion-input
            [label]="'Cantidad a surtir: ' + p.descripcion"
            labelPlacement="stacked"
            fill="outline"
            inputmode="decimal"
            autocomplete="off"
            [maxlength]="16"
            [formControl]="cantidades.at(i)"
            [readonly]="deshabilitado() || pendiente(p) === '0.000'"
            errorText="Usa una cantidad de hasta tres decimales, sin superar lo pendiente."
            helperText="Deja cero si este producto no se surtirá ahora."
          />
        </div>
      }
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      <ion-button type="submit" [disabled]="deshabilitado()">Revisar surtido</ion-button>
    </form>
    <ion-alert
      [isOpen]="confirmacion()"
      header="Registrar surtido"
      message="Las cantidades capturadas quedarán registradas en este pedido."
      [buttons]="botones"
      (didDismiss)="confirmacion.set(false)"
    />
  </section>`,
  styles: `
    :host {
      display: block;
    }
    section {
      margin-block: var(--nu-space-24);
    }
    h2 {
      font-size: var(--nu-font-20);
      font-weight: 600;
    }
    h3 {
      font-size: var(--nu-font-16);
      font-weight: 600;
      margin: 0;
    }
    .partida {
      padding-block: var(--nu-space-16);
      border-bottom: 1px solid var(--nu-border);
    }
    .cantidad {
      font-variant-numeric: tabular-nums;
      color: var(--nu-text-muted);
    }
    ion-input {
      min-height: 48px;
      --border-radius: var(--nu-radius-control);
    }
    ion-button {
      margin-block-start: var(--nu-space-16);
    }
  `,
})
export class PedidoSurtidoComponent {
  readonly partidas = input.required<readonly PartidaPedidoVista[]>();
  readonly deshabilitado = input(false);
  readonly registrar = output<SurtidoCaptura[]>();
  readonly cantidades = new FormArray<FormControl<string>>([]);
  readonly formulario = new FormGroup({ cantidades: this.cantidades });
  readonly error = signal('');
  readonly confirmacion = signal(false);
  private captura: SurtidoCaptura[] = [];
  private readonly revisionCantidades = computed(() =>
    JSON.stringify(this.partidas().map((p) => [p.id, p.cantidad, p.cantidad_surtida])),
  );
  readonly botones = [
    { text: 'Volver', role: 'cancel' },
    {
      text: 'Registrar surtido',
      role: 'confirm',
      handler: () => {
        if (!this.deshabilitado() && this.captura.length) this.registrar.emit(this.captura);
      },
    },
  ];
  constructor() {
    effect(() => {
      this.revisionCantidades();
      const filas = untracked(() => this.partidas());
      this.cantidades.clear();
      this.captura = [];
      this.confirmacion.set(false);
      this.error.set('');
      for (const p of filas)
        this.cantidades.push(
          new FormControl('0.000', {
            nonNullable: true,
            validators: (c) => {
              try {
                cantidadPendientePedido(this.pendiente(p), c.value);
                return null;
              } catch {
                return { cantidad: true };
              }
            },
          }),
        );
    });
  }
  pendiente(p: PartidaPedidoVista) {
    return cantidadPendientePedido(p.cantidad, p.cantidad_surtida);
  }
  revisar() {
    if (this.deshabilitado()) return;
    this.error.set('');
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.error.set('Revisa las cantidades antes de registrar el surtido.');
      return;
    }
    this.captura = this.partidas().flatMap((p, i) => {
      const cantidad = this.cantidades.at(i).value;
      return /^0(?:\.0+)?$/.test(cantidad) ? [] : [{ pedido_partida_id: p.id, cantidad }];
    });
    if (!this.captura.length) {
      this.error.set('Captura al menos una cantidad mayor que cero.');
      return;
    }
    this.confirmacion.set(true);
  }
}
