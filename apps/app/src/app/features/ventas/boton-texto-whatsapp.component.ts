import { Component, input, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, copyOutline } from 'ionicons/icons';
import { formatearImporte } from 'shared';
import type { DatosComprobanteVisual } from './comprobante-visual.js';

/**
 * Copia al portapapeles un resumen en texto plano listo para pegar en WhatsApp.
 */
@Component({
  selector: 'nu-boton-texto-whatsapp',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <ion-button fill="outline" [disabled]="deshabilitado()" (click)="copiarResumen()">
      <ion-icon
        slot="start"
        [name]="copiado() ? 'checkmark-outline' : 'copy-outline'"
        aria-hidden="true"
      />
      {{ copiado() ? 'Resumen copiado' : 'Copiar texto para WhatsApp' }}
    </ion-button>
    @if (aviso()) {
      <p class="ayuda" role="status">{{ aviso() }}</p>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-direction: column;
      gap: 4px;
    }
    .ayuda {
      margin: 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
  `,
})
export class BotonTextoWhatsappComponent {
  readonly datos = input.required<DatosComprobanteVisual>();
  readonly deshabilitado = input(false);
  readonly copiado = signal(false);
  readonly aviso = signal('');

  constructor() {
    addIcons({ copyOutline, checkmarkOutline });
  }

  private construirTexto(d: DatosComprobanteVisual): string {
    const moneda = (v: string) => formatearImporte(v, d.moneda);
    const lineas = [
      `*${d.tipo} ${d.folio}* · ${d.negocio}`,
      `Fecha: ${d.fecha}`,
      `Cliente: ${d.cliente}`,
      `Estado: ${d.estadoTexto}`,
      '',
      'Conceptos:',
      ...d.partidas.map(
        (p) => `- ${p.cantidad} ${p.unidad} ${p.descripcion}: ${moneda(p.total_partida)}`,
      ),
      '',
      `Subtotal: ${moneda(d.subtotal)}`,
      `Impuestos: ${moneda(d.impuestos)}`,
      `*Total: ${moneda(d.total)}*`,
    ];
    if (d.saldo) {
      lineas.push(`Saldo pendiente: ${moneda(d.saldo)}`);
    }
    return lineas.join('\n');
  }

  async copiarResumen(): Promise<void> {
    if (this.deshabilitado()) return;
    const texto = this.construirTexto(this.datos());
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(true);
      this.aviso.set('Texto copiado. Pégalo directo en WhatsApp.');
      setTimeout(() => this.copiado.set(false), 3000);
    } catch {
      this.aviso.set('No se pudo copiar automáticamente al portapapeles.');
    }
  }
}
