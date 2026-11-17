import { firstValueFrom } from 'rxjs';
import type { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
export interface ArchivoPdf {
  contenido: Blob;
  nombre: string;
  url?: string;
}
/** Acota el binario privado antes de entregarlo al visor o al sistema de archivos. */
export async function validarPdf(contenido: Blob): Promise<Blob> {
  if (
    contenido.type.split(';')[0]?.trim().toLowerCase() !== 'application/pdf' ||
    contenido.size < 12 ||
    contenido.size > 8 * 1024 * 1024
  )
    throw invalido();
  const inicio = new TextDecoder().decode(await contenido.slice(0, 8).arrayBuffer());
  const final = new TextDecoder().decode(await contenido.slice(-1024).arrayBuffer());
  if (!inicio.startsWith('%PDF-') || !/%%EOF\s*$/.test(final)) throw invalido();
  return contenido;
}
const invalido = () =>
  new ApiError(502, 'RESPUESTA_INVALIDA', 'No se recibió un PDF válido. Vuelve a intentar.');
export function nombrePdf(folio: string) {
  const nombre = folio
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 60);
  return (nombre || 'documento') + '.pdf';
}
export async function descargarPdfPrivado(
  api: ApiClient,
  ruta: string,
  folio: string,
  comprobar: () => void,
): Promise<ArchivoPdf> {
  comprobar();
  const contenido = await firstValueFrom(api.blob(ruta));
  comprobar();
  await validarPdf(contenido);
  comprobar();
  return { contenido, nombre: nombrePdf(folio) };
}
