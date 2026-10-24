import { isDevMode } from '@angular/core';
import {
  plantillaCotizacionCapturaPdf,
  plantillaPedidoPdf,
  plantillaNotaVentaPdf,
  type CotizacionCapturaPdf,
  type PedidoPdfEntrada,
  type NotaVentaPdfEntrada,
} from 'shared/pdf';
import type { ArchivoPdf } from './archivo-pdf.js';
type MotorPdf = typeof import('pdfmake/build/pdfmake');
let preparacion: Promise<MotorPdf> | null = null;
const recurso = (ruta: string) => new URL(ruta, document.baseURI).href;
async function fuente(nombre: string) {
  const r = await fetch(recurso('pdf/fonts/' + nombre));
  if (!r.ok) throw new Error('No se pudo preparar la fuente del PDF.');
  const datos = new Uint8Array(await r.arrayBuffer());
  let binario = '';
  for (let i = 0; i < datos.length; i += 8192)
    binario += String.fromCharCode(...datos.subarray(i, i + 8192));
  return btoa(binario);
}
async function prepararIonic() {
  if (isDevMode()) return;
  const script = document.createElement('script');
  script.type = 'module';
  script.src = recurso('nu-pdf-ionic.js');
  try {
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('No se pudieron preparar los controles del PDF.'));
      document.head.append(script);
    });
  } finally {
    script.remove();
  }
}
/** Solo recursos públicos del origen propio; nunca guarda captura, sesión ni PDF. */
export function prepararPdfLocal(): Promise<MotorPdf> {
  if (preparacion) return preparacion;
  preparacion = (async () => {
    const [modulo, normal, negrita] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      fuente('Roboto-Regular.ttf'),
      fuente('Roboto-Medium.ttf'),
      import('./pdf-vista.component.js'),
      import('./vista-pdf.js'),
      import('pdfjs-dist'),
      prepararIonic(),
    ]);
    const worker = await fetch(recurso('pdf/pdf.worker.min.mjs'));
    if (!worker.ok) throw new Error('No se pudo preparar el visor PDF.');
    await worker.arrayBuffer();
    const motor = modulo.default;
    motor.addVirtualFileSystem({ 'Roboto-Regular.ttf': normal, 'Roboto-Medium.ttf': negrita });
    motor.addFonts({
      Roboto: {
        normal: 'Roboto-Regular.ttf',
        bold: 'Roboto-Medium.ttf',
        italics: 'Roboto-Regular.ttf',
        bolditalics: 'Roboto-Medium.ttf',
      },
    });
    return motor;
  })().catch((e) => {
    preparacion = null;
    throw e;
  });
  return preparacion;
}
export async function generarPdfLocal(entrada: CotizacionCapturaPdf): Promise<ArchivoPdf> {
  const plantilla = plantillaCotizacionCapturaPdf(entrada),
    motor = await prepararPdfLocal();
  return {
    contenido: await motor.createPdf(plantilla).getBlob(),
    nombre: 'cotizacion-borrador-local.pdf',
  };
}

export async function generarPdfPedidoLocal(entrada: PedidoPdfEntrada): Promise<ArchivoPdf> {
  const plantilla = plantillaPedidoPdf(entrada, true),
    motor = await prepararPdfLocal();
  return {
    contenido: await motor.createPdf(plantilla).getBlob(),
    nombre: 'pedido-copia-local.pdf',
  };
}

export async function generarPdfNotaVentaLocal(entrada: NotaVentaPdfEntrada): Promise<ArchivoPdf> {
  const plantilla = plantillaNotaVentaPdf(entrada, true),
    motor = await prepararPdfLocal();
  return {
    contenido: await motor.createPdf(plantilla).getBlob(),
    nombre: 'nota-venta-copia-local.pdf',
  };
}
