import { Component, computed, input, output, signal } from '@angular/core';
import { IonButton, IonContent, IonIcon, IonInput, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { calculatorOutline, checkmarkOutline, closeOutline, copyOutline } from 'ionicons/icons';
import { formatearImporte, type MonedaNegocio } from 'shared';
import { MotionModalDirective } from '../../shared/motion-ui.js';

const MARGENES_SUGERIDOS = [20, 30, 40, 50, 100] as const;

/**
 * Modal de calculadora rápida para fijar precios con margen de ganancia e IVA.
 */
@Component({
  selector: 'nu-calculadora-precio-modal',
  standalone: true,
  imports: [IonButton, IonContent, IonIcon, IonInput, IonModal, MotionModalDirective],
  template: `
    <ion-modal
      nuMotionModal
      class="nu-modal-formulario modal-calculadora"
      aria-label="Calculadora rápida de precio y margen"
      [isOpen]="abierto()"
      (didDismiss)="cerrar()"
    >
      <ng-template>
        <header class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="calculator-outline" />
            </span>
            <div>
              <h2 class="nu-modal-titulo">Calculadora de precio</h2>
              <p class="nu-modal-subtitulo">
                Calcula utilidad, IVA y precio sugerido al público al instante.
              </p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            aria-label="Cerrar calculadora"
            (click)="cerrar()"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </header>

        <ion-content>
          <div class="nu-modal-cuerpo cuerpo-calc">
            <section class="nu-modal-seccion bloque">
              <div class="fila-modo">
                <span class="etiqueta-grupo">Fórmula de ganancia</span>
                <div class="seg-pildora" role="group" aria-label="Cálculo de ganancia">
                  <button
                    type="button"
                    [attr.aria-pressed]="modo() === 'costo'"
                    (click)="modo.set('costo')"
                  >
                    Sobre costo
                  </button>
                  <button
                    type="button"
                    [attr.aria-pressed]="modo() === 'venta'"
                    (click)="modo.set('venta')"
                  >
                    Sobre venta
                  </button>
                </div>
              </div>

              <div class="campos-dos">
                <ion-input
                  label="Costo unitario (MXN)"
                  labelPlacement="stacked"
                  fill="outline"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  step="0.01"
                  [value]="costoTexto()"
                  (ionInput)="costoTexto.set($event.detail.value ?? '0')"
                />
                <ion-input
                  [label]="
                    modo() === 'costo' ? 'Aumento sobre costo (%)' : 'Margen sobre venta (%)'
                  "
                  labelPlacement="stacked"
                  fill="outline"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  max="999"
                  step="1"
                  [value]="margenTexto()"
                  (ionInput)="margenTexto.set($event.detail.value ?? '0')"
                />
              </div>

              <div class="chips-margen" role="group" aria-label="Porcentajes sugeridos">
                @for (pct of sugeridos; track pct) {
                  <button
                    type="button"
                    class="chip-sugerido"
                    [attr.aria-pressed]="margenNumero() === pct"
                    (click)="margenTexto.set(String(pct))"
                  >
                    {{ pct }} %
                  </button>
                }
              </div>

              <div class="fila-modo">
                <span class="etiqueta-grupo">Tasa de IVA</span>
                <div class="seg-pildora" role="group" aria-label="Tasa de IVA">
                  <button
                    type="button"
                    [attr.aria-pressed]="iva() === 0.16"
                    (click)="iva.set(0.16)"
                  >
                    16 %
                  </button>
                  <button
                    type="button"
                    [attr.aria-pressed]="iva() === 0.08"
                    (click)="iva.set(0.08)"
                  >
                    8 %
                  </button>
                  <button type="button" [attr.aria-pressed]="iva() === 0" (click)="iva.set(0)">
                    Exento
                  </button>
                </div>
              </div>
            </section>

            <section class="nu-modal-seccion resultado-calc" aria-live="polite">
              @if (errorFormula()) {
                <p class="aviso-error" role="alert">{{ errorFormula() }}</p>
              } @else {
                <div class="precio-final">
                  <span>Precio final al público</span>
                  <strong class="numero">{{ moneda(resultado().precioConIva) }}</strong>
                </div>
                <dl class="desglose-calc">
                  <div>
                    <dt>Precio sin IVA</dt>
                    <dd class="numero">{{ moneda(resultado().precioSinIva) }}</dd>
                  </div>
                  <div>
                    <dt>IVA trasladado ({{ Math.round(iva() * 100) }} %)</dt>
                    <dd class="numero">{{ moneda(resultado().montoIva) }}</dd>
                  </div>
                  <div>
                    <dt>Utilidad por pieza</dt>
                    <dd class="numero exito">{{ moneda(resultado().utilidad) }}</dd>
                  </div>
                  <div>
                    <dt>Margen bruto real</dt>
                    <dd class="numero">{{ resultado().margenReal.toFixed(1) }} %</dd>
                  </div>
                </dl>
              }
              @if (avisoCopia()) {
                <p class="ayuda" role="status">{{ avisoCopia() }}</p>
              }
            </section>
          </div>
        </ion-content>

        <footer class="nu-modal-pie pie-calc">
          <ion-button fill="outline" (click)="cerrar()">Cerrar</ion-button>
          <ion-button [disabled]="!!errorFormula()" (click)="copiarPrecio()">
            <ion-icon
              slot="start"
              [name]="copiado() ? 'checkmark-outline' : 'copy-outline'"
              aria-hidden="true"
            />
            {{ copiado() ? 'Precio copiado' : 'Copiar precio final' }}
          </ion-button>
        </footer>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .cuerpo-calc {
      display: grid;
      gap: 16px;
    }
    .bloque {
      display: grid;
      gap: 14px;
    }
    .fila-modo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .etiqueta-grupo {
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text);
    }
    .seg-pildora {
      display: inline-flex;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
    }
    .seg-pildora button {
      min-height: 36px;
      padding: 0 14px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text-muted);
      font: inherit;
      font-size: var(--nu-font-12);
      font-weight: 600;
      cursor: pointer;
    }
    .seg-pildora button[aria-pressed='true'] {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
    }
    .campos-dos {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
      gap: 12px;
    }
    .chips-margen {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chip-sugerido {
      min-height: 34px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface-2);
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-12);
      font-weight: 600;
      cursor: pointer;
    }
    .chip-sugerido[aria-pressed='true'] {
      background: var(--nu-primary-soft);
      border-color: var(--nu-primary);
      color: var(--nu-primary);
    }
    .resultado-calc {
      display: grid;
      gap: 12px;
      background: var(--nu-surface-2);
    }
    .precio-final {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      border-radius: var(--oui-rc);
      background: var(--nu-primary-soft);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 28%, var(--nu-borde-suave));
    }
    .precio-final span {
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text);
    }
    .precio-final strong {
      font-size: var(--nu-font-24);
      font-weight: 600;
      color: var(--nu-primary);
    }
    .desglose-calc {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
      gap: 10px;
    }
    .desglose-calc div {
      padding: 10px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      display: grid;
      gap: 2px;
    }
    .desglose-calc dt {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .desglose-calc dd {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
      color: var(--nu-text);
    }
    .desglose-calc dd.exito {
      color: var(--nu-success);
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
    .pie-calc {
      justify-content: flex-end;
      gap: 8px;
    }
    .ayuda {
      margin: 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .aviso-error {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-danger-soft);
      color: var(--nu-danger);
      font-size: var(--nu-font-14);
    }
  `,
})
export class CalculadoraPrecioComponent {
  readonly monedaNegocio = input<MonedaNegocio>();
  readonly abierto = input(false);
  readonly cerrada = output<void>();

  readonly Math = Math;
  readonly String = String;
  readonly sugeridos = MARGENES_SUGERIDOS;
  readonly modo = signal<'costo' | 'venta'>('costo');
  readonly costoTexto = signal('100');
  readonly margenTexto = signal('35');
  readonly iva = signal<0.16 | 0.08 | 0>(0.16);
  readonly copiado = signal(false);
  readonly avisoCopia = signal('');

  readonly margenNumero = computed(() => Math.max(0, parseFloat(this.margenTexto()) || 0));

  readonly errorFormula = computed(() => {
    if (this.modo() === 'venta' && this.margenNumero() >= 100) {
      return 'El margen sobre venta debe ser menor a 100 %.';
    }
    return '';
  });

  readonly resultado = computed(() => {
    const costo = Math.max(0, parseFloat(this.costoTexto()) || 0);
    const pct = this.margenNumero();
    const precioSinIva =
      this.modo() === 'costo' ? costo * (1 + pct / 100) : pct >= 100 ? 0 : costo / (1 - pct / 100);
    const montoIva = precioSinIva * this.iva();
    const precioConIva = precioSinIva + montoIva;
    const utilidad = precioSinIva - costo;
    const margenReal = precioSinIva > 0 ? (utilidad / precioSinIva) * 100 : 0;
    return { precioSinIva, montoIva, precioConIva, utilidad, margenReal };
  });

  constructor() {
    addIcons({ calculatorOutline, closeOutline, copyOutline, checkmarkOutline });
  }

  moneda(valor: number): string {
    return formatearImporte(valor.toFixed(2), this.monedaNegocio());
  }

  async copiarPrecio(): Promise<void> {
    if (this.errorFormula()) return;
    const texto = this.resultado().precioConIva.toFixed(2);
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(true);
      this.avisoCopia.set(`Precio ${this.moneda(this.resultado().precioConIva)} copiado.`);
      setTimeout(() => this.copiado.set(false), 3000);
    } catch {
      this.avisoCopia.set('No se pudo copiar automáticamente.');
    }
  }

  cerrar(): void {
    this.avisoCopia.set('');
    this.cerrada.emit();
  }
}
