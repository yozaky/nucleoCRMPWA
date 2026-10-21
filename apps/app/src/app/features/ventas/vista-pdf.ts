import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { validarPdf } from './archivo-pdf.js';
/** Una página a la vez: cancela renders anteriores y libera el worker al cerrar. */
export class VistaPdf {
  readonly paginas: number;
  private render: RenderTask | undefined;
  private revision = 0;
  private cerrada = false;
  constructor(
    private readonly documento: PDFDocumentProxy,
    private readonly liberar: () => void,
  ) {
    this.paginas = documento.numPages;
  }
  async mostrar(
    numero: number,
    canvas: HTMLCanvasElement,
    ancho: number,
    zoom = 1,
  ): Promise<string | null> {
    if (this.cerrada) return null;
    if (!Number.isInteger(numero) || numero < 1 || numero > this.paginas)
      throw new Error('La página no existe.');
    const revision = ++this.revision,
      anterior = this.render;
    anterior?.cancel();
    if (anterior) await anterior.promise.catch(() => undefined);
    const pagina = await this.documento.getPage(numero);
    if (this.cerrada || revision !== this.revision) return null;
    const base = pagina.getViewport({ scale: 1 }),
      factor = Math.min(globalThis.devicePixelRatio || 1, 2);
    const escala =
      (Math.max(240, Math.min(ancho, 1200)) / base.width) * Math.max(1, Math.min(zoom, 2));
    const viewport = pagina.getViewport({ scale: escala * factor });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.width = viewport.width / factor + 'px';
    canvas.style.height = viewport.height / factor + 'px';
    const render = pagina.render({ canvas, viewport, annotationMode: 0 });
    this.render = render;
    try {
      await render.promise;
    } catch (e) {
      if (this.cerrada || revision !== this.revision) return null;
      throw e;
    }
    if (this.cerrada || revision !== this.revision) return null;
    const texto = await pagina.getTextContent();
    if (this.cerrada || revision !== this.revision) return null;
    return texto.items
      .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
      .join('');
  }
  cerrar() {
    if (this.cerrada) return;
    this.cerrada = true;
    this.revision++;
    this.render?.cancel();
    this.liberar();
  }
}
export async function abrirVistaPdf(contenido: Blob, cancelacion: AbortSignal): Promise<VistaPdf> {
  await validarPdf(contenido);
  cancelacion.throwIfAborted();
  const pdf = await import('pdfjs-dist');
  cancelacion.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = new URL('pdf/pdf.worker.min.mjs', document.baseURI).href;
  const data = new Uint8Array(await contenido.arrayBuffer());
  cancelacion.throwIfAborted();
  const tarea = pdf.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    useWasm: false,
    stopAtErrors: true,
    enableXfa: false,
    verbosity: 0,
  });
  let cerrada = false;
  const liberar = () => {
    if (cerrada) return;
    cerrada = true;
    cancelacion.removeEventListener('abort', liberar);
    void tarea.destroy().catch(() => undefined);
  };
  cancelacion.addEventListener('abort', liberar, { once: true });
  try {
    const documento = await tarea.promise;
    cancelacion.throwIfAborted();
    return new VistaPdf(documento, liberar);
  } catch (e) {
    liberar();
    throw e;
  }
}
