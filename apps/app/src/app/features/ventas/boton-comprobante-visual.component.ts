import { Component, input, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { imageOutline } from 'ionicons/icons';
import { generarComprobantePng, type DatosComprobanteVisual } from './comprobante-visual.js';

@Component({
  selector: 'nu-boton-comprobante-visual',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <ion-button
      fill="outline"
      [disabled]="generando() || deshabilitado()"
      (click)="compartirODescargar()"
    >
      <ion-icon slot="start" name="image-outline" aria-hidden="true" />
      {{ generando() ? 'Generando imagen…' : 'Imagen para WhatsApp' }}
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
export class BotonComprobanteVisualComponent {
  readonly datos = input.required<DatosComprobanteVisual>();
  readonly deshabilitado = input(false);
  readonly generando = signal(false);
  readonly aviso = signal('');

  constructor() {
    addIcons({ imageOutline });
  }

  async compartirODescargar(): Promise<void> {
    if (this.generando() || this.deshabilitado()) return;
    this.generando.set(true);
    this.aviso.set('');
    try {
      const d = this.datos();
      const blob = await generarComprobantePng(d);
      const nombreArchivo = `${d.tipo.toLowerCase().replace(/\s+/gu, '-')}-${d.folio}.png`;
      const archivo = new File([blob], nombreArchivo, { type: 'image/png' });
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav?.canShare?.({ files: [archivo] }) && typeof nav.share === 'function') {
        await nav.share({
          files: [archivo],
          title: `${d.tipo} ${d.folio}`,
          text: `${d.tipo} ${d.folio} · ${d.negocio}`,
        });
        this.aviso.set('Imagen lista para compartir.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreArchivo;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      this.aviso.set('Imagen descargada. Adjúntala en WhatsApp.');
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return;
      this.aviso.set('No se pudo generar la imagen. Puedes usar el PDF.');
    } finally {
      this.generando.set(false);
    }
  }
}
