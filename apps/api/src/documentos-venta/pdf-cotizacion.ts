import path from 'node:path';
import pdfmake from 'pdfmake';
import {
  plantillaCotizacionPdf,
  plantillaDatosClientePdf,
  plantillaEstadoCuentaPdf,
  type EstadoCuentaPdfEntrada,
  plantillaNotaVentaPdf,
  type NotaVentaPdfEntrada,
  plantillaPedidoPdf,
  type PedidoPdfEntrada,
  type CotizacionPdfEntrada,
} from 'shared/pdf';
import type { AccesoDatosRespuesta } from 'shared';

const carpeta = path.join(path.dirname(require.resolve('pdfmake/package.json')), 'fonts', 'Roboto');
const normal = path.join(carpeta, 'Roboto-Regular.ttf'),
  negrita = path.join(carpeta, 'Roboto-Medium.ttf');
const permitidos = new Set([normal, negrita]);
pdfmake.addFonts({ Roboto: { normal, bold: negrita, italics: normal, bolditalics: negrita } });
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((archivo) => permitidos.has(path.resolve(archivo)));

/** El PDF queda completo en memoria antes de iniciar una descarga; no publica archivos. */
export async function generarPdfCotizacion(entrada: CotizacionPdfEntrada): Promise<Buffer> {
  return pdfmake.createPdf(plantillaCotizacionPdf(entrada)).getBuffer();
}

export async function generarPdfPedido(entrada: PedidoPdfEntrada): Promise<Buffer> {
  return pdfmake.createPdf(plantillaPedidoPdf(entrada)).getBuffer();
}

export async function generarPdfNotaVenta(entrada: NotaVentaPdfEntrada): Promise<Buffer> {
  return pdfmake.createPdf(plantillaNotaVentaPdf(entrada)).getBuffer();
}
export async function generarPdfEstadoCuenta(entrada: EstadoCuentaPdfEntrada): Promise<Buffer> {
  return pdfmake.createPdf(plantillaEstadoCuentaPdf(entrada)).getBuffer();
}
export async function generarPdfDatosCliente(entrada: AccesoDatosRespuesta): Promise<Buffer> {
  return pdfmake.createPdf(plantillaDatosClientePdf(entrada)).getBuffer();
}
