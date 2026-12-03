import { Component, computed, inject, input, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { logoWhatsapp, copyOutline, checkmarkOutline } from 'ionicons/icons';
import { formatearImporte } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';

/**
 * Genera un resumen ejecutivo del dia en texto plano, listo para
 * compartir por WhatsApp o copiar al portapapeles. Recibe los datos
 * del resumen del dia como inputs para no duplicar consultas.
 */
@Component({
  selector: 'nu-resumen-compartible',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <div class="compartir-resumen">
      <ion-button size="small" fill="outline" (click)="copiar()">
        <ion-icon
          slot="start"
          [name]="copiado() ? 'checkmark-outline' : 'copy-outline'"
          aria-hidden="true"
        />
        {{ copiado() ? 'Resumen copiado' : 'Copiar resumen del día' }}
      </ion-button>
      <ion-button size="small" fill="outline" (click)="compartirWhatsApp()">
        <ion-icon slot="start" name="logo-whatsapp" aria-hidden="true" />
        Compartir por WhatsApp
      </ion-button>
      @if (aviso()) {
        <span class="aviso-compartir" role="status">{{ aviso() }}</span>
      }
    </div>
  `,
  styles: `
    .compartir-resumen {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .aviso-compartir {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
  `,
})
export class ResumenCompartibleComponent {
  readonly ventasHoy = input('0.00');
  readonly notasHoy = input(0);
  readonly cobradoHoy = input('0.00');
  readonly pagosHoy = input(0);
  readonly cobrosPendientes = input(0);
  readonly cobrosSaldo = input('0.00');
  readonly cobrosVencidos = input(0);
  readonly cotizacionesAbiertas = input(0);
  readonly stockBajo = input(0);

  readonly copiado = signal(false);
  readonly aviso = signal('');
  private readonly acceso = inject(AccesoService);

  constructor() {
    addIcons({ logoWhatsapp, copyOutline, checkmarkOutline });
  }

  private readonly empresa = computed(
    () => this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'Mi negocio',
  );

  private construirTexto(): string {
    const imp = (valor: string) => formatearImporte(valor, this.acceso.moneda());
    const hoy = new Intl.DateTimeFormat('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());

    const lineas = [`*Resumen del dia* · ${this.empresa()}`, hoy, ''];

    if (parseFloat(this.ventasHoy()) > 0 || this.notasHoy() > 0) {
      lineas.push(
        `Vendido hoy: *${imp(this.ventasHoy())}* (${this.notasHoy()} ${this.notasHoy() === 1 ? 'nota' : 'notas'})`,
      );
    }

    if (parseFloat(this.cobradoHoy()) > 0 || this.pagosHoy() > 0) {
      lineas.push(
        `Cobrado hoy: *${imp(this.cobradoHoy())}* (${this.pagosHoy()} ${this.pagosHoy() === 1 ? 'abono' : 'abonos'})`,
      );
    }

    if (this.cobrosPendientes() > 0) {
      lineas.push(
        `Por cobrar: ${imp(this.cobrosSaldo())} (${this.cobrosPendientes()} ${this.cobrosPendientes() === 1 ? 'nota' : 'notas'})`,
      );
    }

    if (this.cobrosVencidos() > 0) {
      lineas.push(
        `Vencidos: ${this.cobrosVencidos()} ${this.cobrosVencidos() === 1 ? 'nota' : 'notas'}`,
      );
    }

    if (this.cotizacionesAbiertas() > 0) {
      lineas.push(`Cotizaciones abiertas: ${this.cotizacionesAbiertas()}`);
    }

    if (this.stockBajo() > 0) {
      lineas.push(`Productos bajo el minimo: ${this.stockBajo()}`);
    }

    if (lineas.length <= 3) {
      lineas.push('Sin actividad registrada hoy.');
    }

    return lineas.join('\n');
  }

  async copiar(): Promise<void> {
    const texto = this.construirTexto();
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(true);
      this.aviso.set('Pegalo en WhatsApp o donde prefieras.');
      setTimeout(() => this.copiado.set(false), 3000);
    } catch {
      this.aviso.set('No se pudo copiar al portapapeles.');
    }
  }

  compartirWhatsApp(): void {
    const texto = encodeURIComponent(this.construirTexto());
    window.open(`https://wa.me/?text=${texto}`, '_blank');
    this.aviso.set('Elige el contacto en WhatsApp.');
  }
}
