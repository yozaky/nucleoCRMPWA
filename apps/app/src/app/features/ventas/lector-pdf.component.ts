import { puedeCompartirPdf, compartirPdf, descargarPdf } from './compartir-pdf.js';
import {
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  IonFooter,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonContent,
  IonIcon,
  IonSkeletonText,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  downloadOutline,
  shareSocialOutline,
} from 'ionicons/icons';
import type { ArchivoPdf } from './archivo-pdf.js';
import type { VistaPdf } from './vista-pdf.js';
@Component({
  selector: 'nu-lector-pdf',
  imports: [
    IonFooter,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonIcon,
    IonSkeletonText,
  ],
  template: `<ion-header
      ><ion-toolbar
        ><ion-title role="heading" aria-level="1">Vista previa PDF</ion-title
        ><ion-buttons slot="end"
          ><ion-button (click)="cerrar.emit()">
            <ion-icon name="close-outline" slot="start" aria-hidden="true" />
            Cerrar
          </ion-button></ion-buttons
        ></ion-toolbar
      ></ion-header
    >
    <ion-content
      ><section class="visor" aria-label="Documento PDF">
        <p class="nombre">{{ archivo().nombre }}</p>
        <nav aria-label="Páginas del PDF">
          <ion-button fill="outline" [disabled]="pagina() <= 1 || cargando()" (click)="cambiar(-1)">
            <ion-icon name="chevron-back-outline" slot="start" aria-hidden="true" />
            Anterior </ion-button
          ><span role="status">Página {{ pagina() }} de {{ paginas() || '…' }}</span
          ><ion-button
            fill="outline"
            [disabled]="pagina() >= paginas() || cargando()"
            (click)="cambiar(1)"
          >
            Siguiente
            <ion-icon name="chevron-forward-outline" slot="end" aria-hidden="true" />
          </ion-button>
        </nav>
        <div class="zoom">
          <ion-button fill="clear" [disabled]="zoom() <= 1 || cargando()" (click)="ampliar(-0.25)"
            >Reducir</ion-button
          ><span>{{ zoom() * 100 }} %</span
          ><ion-button fill="clear" [disabled]="zoom() >= 2 || cargando()" (click)="ampliar(0.25)"
            >Ampliar</ion-button
          >
        </div>
        @if (error()) {
          <p role="alert">{{ error() }}</p>
          <ion-button fill="outline" (click)="reintentar()">Volver a intentar</ion-button>
        }
        <div class="papel" #contenedor [attr.aria-busy]="cargando()">
          @if (cargando() && !listo()) {
            <div class="carga-inicial" role="status">
              <p>Preparando página…</p>
              <ion-skeleton-text [animated]="false" class="esqueleto" />
            </div>
          }
          <canvas #lienzo [class.oculto]="!listo()" aria-hidden="true"></canvas>
        </div>
        @if (texto()) {
          <details>
            <summary>Texto de la página {{ pagina() }}</summary>
            <pre>{{ texto() }}</pre>
          </details>
        }
        <ng-content /></section></ion-content
    ><ion-footer
      ><div class="pie">
        <div class="archivos">
          @if (puedeCompartir()) {
            <ion-button [disabled]="compartiendo()" (click)="compartir()">
              <ion-icon name="share-social-outline" slot="start" aria-hidden="true" />
              Compartir PDF
            </ion-button>
          }
          <ion-button [fill]="puedeCompartir() ? 'outline' : 'solid'" (click)="descargar()">
            <ion-icon name="download-outline" slot="start" aria-hidden="true" />
            Descargar PDF
          </ion-button>
        </div>
        @if (avisoArchivo()) {
          <p role="status">{{ avisoArchivo() }}</p>
        }
        @if (errorArchivo()) {
          <p role="alert">{{ errorArchivo() }}</p>
        }
      </div></ion-footer
    >`,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
      }
      .visor {
        padding: 16px;
        scrollbar-gutter: stable;
      }
      .pie {
        padding: var(--nu-space-12) var(--nu-space-16);
        border-top: 1px solid var(--nu-border);
        background: var(--nu-surface);
      }
      .pie p {
        margin: 8px 0 0;
      }
      .archivos {
        display: flex;
        gap: var(--nu-space-8);
        flex-wrap: wrap;
      }
      .archivos ion-button {
        margin: 0;
      }
      ion-icon[slot] {
        flex-shrink: 0;
        font-size: var(--nu-font-20);
      }
      @media (max-width: 575px) {
        .archivos ion-button {
          flex: 1 1 auto;
        }
      }
      .nombre {
        margin: 0 0 12px;
        overflow-wrap: anywhere;
        color: var(--nu-text-muted);
      }
      nav {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: center;
        gap: var(--nu-space-4);
      }
      nav ion-button {
        --padding-start: var(--nu-space-8);
        --padding-end: var(--nu-space-8);
        justify-self: start;
        max-inline-size: 100%;
        margin: 0;
      }
      nav ion-button:last-child {
        justify-self: end;
      }
      nav span {
        text-align: center;
      }
      .zoom {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
        flex-wrap: wrap;
      }
      nav span,
      .zoom span {
        font-variant-numeric: tabular-nums;
      }
      .zoom {
        justify-content: center;
        margin: 8px 0;
      }
      .papel {
        position: relative;
        overflow: auto;
        width: 100%;
        min-height: 480px;
        display: flex;
        flex-direction: column;
        align-items: center;
        background: var(--nu-surface);
        border-radius: 4px;
      }
      .carga-inicial {
        width: 100%;
        min-height: 480px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }
      .esqueleto {
        width: 100%;
        max-width: 800px;
        min-height: 420px;
        margin: 0;
      }
      canvas {
        display: block;
        background: var(--nu-pdf-papel);
        max-width: 100%;
      }
      canvas.oculto {
        display: none;
      }
      summary {
        min-height: 44px;
        padding: 12px 0;
        cursor: pointer;
      }
      pre {
        font: inherit;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        border-top: 1px solid var(--nu-border);
        padding-top: 12px;
      }
      details {
        margin-top: 16px;
      }
    `,
  ],
})
export class LectorPdfComponent {
  readonly compartiendo = signal(false);
  readonly avisoArchivo = signal('');
  readonly errorArchivo = signal('');
  async compartir() {
    if (this.compartiendo()) return;
    this.compartiendo.set(true);
    this.avisoArchivo.set('');
    this.errorArchivo.set('');
    try {
      const archivo = this.archivo(),
        cancelacion = this.cancelacion;
      const r = await compartirPdf(
        archivo,
        () => !cancelacion?.signal.aborted && this.archivo() === archivo,
      );
      if (!this.cancelacion?.signal.aborted)
        this.avisoArchivo.set(
          r === 'compartido' ? 'PDF compartido.' : r === 'descargado' ? 'Descarga preparada.' : '',
        );
    } catch (e) {
      if (!this.cancelacion?.signal.aborted)
        this.errorArchivo.set(e instanceof Error ? e.message : 'No se pudo compartir el PDF.');
    } finally {
      if (!this.cancelacion?.signal.aborted) this.compartiendo.set(false);
    }
  }
  descargar() {
    this.avisoArchivo.set('');
    this.errorArchivo.set('');
    try {
      descargarPdf(this.archivo());
      this.avisoArchivo.set('Descarga preparada.');
    } catch {
      this.errorArchivo.set('No se pudo descargar el PDF. Vuelve a intentar.');
    }
  }

  readonly archivo = input.required<ArchivoPdf>();
  readonly puedeCompartir = computed(() => puedeCompartirPdf(this.archivo()));
  readonly cerrar = output<void>();
  readonly pagina = signal(1);
  readonly paginas = signal(0);
  readonly zoom = signal(1);
  readonly cargando = signal(true);
  readonly listo = signal(false);
  readonly error = signal('');
  readonly texto = signal('');
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly contenedor = viewChild<ElementRef<HTMLElement>>('contenedor');
  private visor: VistaPdf | null = null;
  private cancelacion: AbortController | null = null;
  private revision = 0;
  constructor() {
    addIcons({
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
      downloadOutline,
      shareSocialOutline,
    });
    effect((onCleanup) => {
      const archivo = this.archivo(),
        canvas = this.lienzo()?.nativeElement,
        contenedor = this.contenedor()?.nativeElement;
      if (!canvas || !contenedor) return;
      const cancelacion = new AbortController();
      this.cancelacion = cancelacion;
      this.pagina.set(1);
      this.paginas.set(0);
      this.zoom.set(1);
      this.texto.set('');
      this.error.set('');
      this.listo.set(false);
      this.cargando.set(true);
      let ancho = contenedor.clientWidth;
      let frameResize: number | null = null;
      const observador = new ResizeObserver((entries) => {
        const actual = Math.round(entries[0]?.contentRect.width ?? 0);
        if (actual > 0 && Math.abs(actual - ancho) > 4) {
          ancho = actual;
          if (frameResize !== null) cancelAnimationFrame(frameResize);
          frameResize = requestAnimationFrame(() => {
            frameResize = null;
            void this.dibujar();
          });
        }
      });
      observador.observe(contenedor);
      onCleanup(() => {
        if (frameResize !== null) cancelAnimationFrame(frameResize);
        cancelacion.abort();
        observador.disconnect();
        this.visor?.cerrar();
        this.visor = null;
        this.revision++;
        canvas.width = 1;
        canvas.height = 1;
      });
      void this.abrir(archivo, cancelacion);
    });
  }
  private async abrir(archivo: ArchivoPdf, cancelacion: AbortController) {
    try {
      const motor = await import('./vista-pdf.js');
      if (cancelacion.signal.aborted) return;
      const visor = await motor.abrirVistaPdf(archivo.contenido, cancelacion.signal);
      if (cancelacion.signal.aborted) {
        visor.cerrar();
        return;
      }
      this.visor = visor;
      this.paginas.set(visor.paginas);
      await this.dibujar();
    } catch {
      if (!cancelacion.signal.aborted) {
        this.cargando.set(false);
        this.error.set('No se pudo mostrar el PDF. Vuelve a intentar o descarga el archivo.');
      }
    }
  }
  async dibujar() {
    const visor = this.visor,
      canvas = this.lienzo()?.nativeElement,
      contenedor = this.contenedor()?.nativeElement,
      cancelacion = this.cancelacion;
    if (!visor || !canvas || !contenedor || !cancelacion || cancelacion.signal.aborted) return;
    const revision = ++this.revision;
    this.cargando.set(true);
    this.error.set('');
    try {
      const texto = await visor.mostrar(this.pagina(), canvas, contenedor.clientWidth, this.zoom());
      if (revision === this.revision && !cancelacion.signal.aborted && texto !== null) {
        this.texto.set(texto);
        this.listo.set(true);
      }
    } catch {
      if (revision === this.revision && !cancelacion.signal.aborted)
        this.error.set('No se pudo dibujar esta página. Vuelve a intentar.');
    } finally {
      if (revision === this.revision && !cancelacion.signal.aborted) this.cargando.set(false);
    }
  }
  cambiar(direccion: number) {
    const siguiente = this.pagina() + direccion;
    if (this.cargando() || siguiente < 1 || siguiente > this.paginas()) return;
    this.pagina.set(siguiente);
    void this.dibujar();
  }
  ampliar(cambio: number) {
    if (this.cargando()) return;
    this.zoom.update((z) => Math.max(1, Math.min(2, z + cambio)));
    void this.dibujar();
  }
  reintentar() {
    if (this.visor) void this.dibujar();
    else if (this.cancelacion && !this.cancelacion.signal.aborted) {
      this.error.set('');
      this.cargando.set(true);
      void this.abrir(this.archivo(), this.cancelacion);
    }
  }
}
