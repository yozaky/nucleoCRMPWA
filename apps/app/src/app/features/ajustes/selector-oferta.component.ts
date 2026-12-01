import { Component, computed, input, output, signal } from '@angular/core';
import { IonLabel, IonRadio, IonRadioGroup, IonSegment, IonSegmentButton } from '@ionic/angular';
import { formatearImporte, type OfertaFacturacion } from 'shared';

export function importeOferta(centavos: number) {
  return formatearImporte(
    `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`,
  );
}

@Component({
  selector: 'nu-selector-oferta',
  imports: [IonLabel, IonRadio, IonRadioGroup, IonSegment, IonSegmentButton],
  styles: `
    :host {
      display: grid;
      gap: var(--nu-space-12);
      max-width: 32rem;
    }
    ion-segment {
      max-width: 22rem;
    }
    ion-segment ion-segment-button {
      --color: var(--nu-text);
      --color-checked: var(--nu-text);
      --indicator-color: transparent;
    }
    ion-segment-button ion-label {
      color: var(--nu-text);
    }
    ion-segment-button.segment-button-checked {
      background: var(--nu-primary-soft);
    }
    ion-segment-button.segment-button-checked ion-label {
      font-weight: var(--nu-font-semibold);
    }
    ion-radio-group {
      display: block;
      border: var(--nu-border-width) solid var(--nu-border);
      border-radius: var(--nu-radius-control);
      overflow: hidden;
    }
    ion-radio {
      width: 100%;
      min-height: var(--nu-touch-min);
      padding: var(--nu-space-12);
      box-sizing: border-box;
      --border-radius: 999px;
    }
    ion-radio + ion-radio {
      border-block-start: var(--nu-border-width) solid var(--nu-border);
    }
    ion-radio[aria-checked='true'] {
      background: var(--nu-primary-soft);
    }
    .contenido {
      display: grid;
      gap: var(--nu-space-4);
      white-space: normal;
    }
    strong {
      font-weight: var(--nu-font-semibold);
    }
    .precio {
      color: var(--nu-text-muted);
      font-variant-numeric: tabular-nums;
    }
    p {
      color: var(--nu-text-muted);
      margin: 0;
    }
  `,
  template: `
    <ion-segment
      aria-label="Periodicidad de pago"
      [value]="periodicidad()"
      (ionChange)="cambiarPeriodo($event.detail.value)"
    >
      <ion-segment-button value="mensual"><ion-label>Mensual</ion-label></ion-segment-button>
      <ion-segment-button value="anual"><ion-label>Anual</ion-label></ion-segment-button>
    </ion-segment>
    @if (disponibles().length) {
      <ion-radio-group
        aria-label="Planes disponibles"
        [value]="elegida()"
        (ionChange)="cambiarOferta($event.detail.value)"
      >
        @for (oferta of disponibles(); track oferta.id) {
          <ion-radio [value]="oferta.id" labelPlacement="end" justify="start">
            <span class="contenido">
              <strong>{{ oferta.nombre }}</strong>
              <span class="precio"
                >{{ importe(oferta.monto_centavos) }} MXN
                {{ oferta.periodicidad === 'anual' ? 'al año' : 'al mes' }}</span
              >
            </span>
          </ion-radio>
        }
      </ion-radio-group>
      <p>Precios de prueba con IVA incluido.</p>
    } @else {
      <p role="status">No hay planes disponibles para esta periodicidad.</p>
    }
  `,
})
export class SelectorOfertaComponent {
  readonly ofertas = input.required<readonly OfertaFacturacion[]>();
  readonly seleccion = output<OfertaFacturacion | null>();
  readonly periodicidad = signal<OfertaFacturacion['periodicidad']>('mensual');
  readonly elegida = signal<string | null>(null);
  readonly disponibles = computed(() =>
    this.ofertas().filter((oferta) => oferta.periodicidad === this.periodicidad()),
  );
  readonly importe = importeOferta;

  cambiarPeriodo(valor: unknown) {
    if ((valor !== 'mensual' && valor !== 'anual') || valor === this.periodicidad()) return;
    this.periodicidad.set(valor);
    this.elegida.set(null);
    this.seleccion.emit(null);
  }

  cambiarOferta(valor: unknown) {
    const oferta = this.disponibles().find(({ id }) => id === valor);
    if (!oferta) return;
    this.elegida.set(oferta.id);
    this.seleccion.emit(oferta);
  }
}
