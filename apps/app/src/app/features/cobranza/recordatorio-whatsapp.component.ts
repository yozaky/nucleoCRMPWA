import { Component, computed, inject, input, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { logoWhatsapp, copyOutline, checkmarkOutline } from 'ionicons/icons';
import { formatearImporteAgregado, type CobranzaResumen, type MonedaNegocio } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';

type ClienteCobranza = CobranzaResumen['datos'][number];

/**
 * Genera un recordatorio de cobro personalizado y lo abre directo en WhatsApp
 * o lo copia al portapapeles. Usa wa.me con texto pre-armado.
 */
@Component({
  selector: 'nu-recordatorio-whatsapp',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <div class="recordatorio-wa">
      @if (telefono()) {
        <ion-button size="small" fill="outline" (click)="abrirWhatsApp()">
          <ion-icon slot="start" name="logo-whatsapp" aria-hidden="true" />
          Recordar cobro
        </ion-button>
      }
      <ion-button size="small" fill="outline" [disabled]="copiado()" (click)="copiarRecordatorio()">
        <ion-icon
          slot="start"
          [name]="copiado() ? 'checkmark-outline' : 'copy-outline'"
          aria-hidden="true"
        />
        {{ copiado() ? 'Copiado' : 'Copiar recordatorio' }}
      </ion-button>
      @if (aviso()) {
        <span class="aviso-wa" role="status">{{ aviso() }}</span>
      }
    </div>
  `,
  styles: `
    .recordatorio-wa {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .aviso-wa {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
  `,
})
export class RecordatorioWhatsappComponent {
  readonly cliente = input.required<ClienteCobranza>();
  readonly moneda = input<MonedaNegocio>('MXN');
  readonly copiado = signal(false);
  readonly aviso = signal('');
  private readonly acceso = inject(AccesoService);

  constructor() {
    addIcons({ logoWhatsapp, copyOutline, checkmarkOutline });
  }

  readonly telefono = computed(() => {
    const c = this.cliente();
    // El campo telefono viene del resumen de cobranza si existe
    const r = c as Record<string, unknown>;
    return 'telefono' in c && typeof r['telefono'] === 'string' ? r['telefono'] : null;
  });

  private construirMensaje(): string {
    const c = this.cliente();
    const empresa = this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'nuestro negocio';
    const saldo = formatearImporteAgregado(c.saldo, this.moneda());
    const vencidas = c.notas_vencidas;
    const nombre = c.nombre.trim() || 'estimado cliente';

    const lineas = [`Hola ${nombre}, te saluda ${empresa}.`, ''];

    if (vencidas > 0) {
      lineas.push(
        `Te recordamos amablemente que tienes un saldo pendiente de *${saldo}* con *${vencidas}* ${vencidas === 1 ? 'nota vencida' : 'notas vencidas'}.`,
      );
    } else {
      lineas.push(`Te recordamos que tienes un saldo pendiente de *${saldo}*.`);
    }

    lineas.push(
      '',
      'Con gusto te compartimos los datos para tu pago o resolvemos cualquier duda.',
      '',
      `${empresa}`,
    );

    return lineas.join('\n');
  }

  abrirWhatsApp(): void {
    const tel = this.telefono();
    if (!tel) return;
    const limpio = tel.replace(/\D/gu, '');
    const numero = limpio.startsWith('52') ? limpio : `52${limpio}`;
    const texto = encodeURIComponent(this.construirMensaje());
    window.open(`https://wa.me/${numero}?text=${texto}`, '_blank');
    this.aviso.set('Confirma el envio en WhatsApp.');
  }

  async copiarRecordatorio(): Promise<void> {
    const texto = this.construirMensaje();
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(true);
      this.aviso.set('Texto copiado. Pegalo directo en WhatsApp.');
      setTimeout(() => this.copiado.set(false), 3000);
    } catch {
      this.aviso.set('No se pudo copiar al portapapeles.');
    }
  }
}
