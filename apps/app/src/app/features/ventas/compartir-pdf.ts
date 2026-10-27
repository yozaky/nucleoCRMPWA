import { nombrePdf, type ArchivoPdf } from './archivo-pdf.js';
import { Capacitor } from '@capacitor/core';
function archivoSistema(archivo: ArchivoPdf) {
  return new File([archivo.contenido], nombrePdf(archivo.nombre.replace(/\.pdf$/i, '')), {
    type: 'application/pdf',
  });
}
export function puedeCompartirPdf(archivo: ArchivoPdf): boolean {
  if (Capacitor.getPlatform() === 'android') return true;
  try {
    return (
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [archivoSistema(archivo)] })
    );
  } catch {
    return false;
  }
}
/** Se llama directamente desde el gesto de la persona, sin esperas previas. */
export async function compartirPdf(
  archivo: ArchivoPdf,
  vigente: () => boolean = () => true,
): Promise<'compartido' | 'cancelado' | 'descargado'> {
  if (!vigente()) return 'cancelado';
  if (Capacitor.getPlatform() === 'android') {
    const { compartirPdfNativo } = await import('../../core/pdf-nativo.js');
    return compartirPdfNativo(archivo, vigente);
  }
  if (!puedeCompartirPdf(archivo)) {
    descargarPdf(archivo);
    return 'descargado';
  }
  try {
    await navigator.share({ files: [archivoSistema(archivo)], title: archivo.nombre });
    return 'compartido';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado';
    throw new Error(
      'No se pudo compartir el PDF. Puedes descargarlo y enviarlo desde tus archivos.',
      { cause: e },
    );
  }
}
export function descargarPdf(archivo: ArchivoPdf): void {
  const url = URL.createObjectURL(archivo.contenido),
    enlace = document.createElement('a');
  try {
    enlace.href = url;
    enlace.download = nombrePdf(archivo.nombre.replace(/\.pdf$/i, ''));
    enlace.rel = 'noopener';
    enlace.hidden = true;
    document.body.append(enlace);
    enlace.click();
  } finally {
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
