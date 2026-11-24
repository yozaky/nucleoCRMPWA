import { Capacitor } from '@capacitor/core';
import { InjectionToken } from '@angular/core';
import { nombrePdf, validarPdf, type ArchivoPdf } from '../features/ventas/archivo-pdf.js';

// La copia JSON comparte la caché privada y el retiro de archivos al cerrar sesión.
const DIRECTORIO = 'nucleo-pdf';
export const NOMBRE_EXPORTACION_NEGOCIO = 'datos-del-negocio.json';
type DialogoCompartir = { title: string; dialogTitle: string };

export const LIMPIAR_PDF_NATIVOS = new InjectionToken<() => Promise<void>>(
  'Retirar PDF temporales',
  {
    factory: () => () => limpiarPdfNativos(),
  },
);
export interface PuertoPdfNativo {
  escribir(ruta: string, datos: string): Promise<string>;
  retirar(ruta: string): Promise<void>;
  limpiar(): Promise<void>;
  compartir(uri: string, dialogo?: DialogoCompartir): Promise<'compartido' | 'cancelado'>;
}

export async function cargarPuertoPdfNativo(): Promise<PuertoPdfNativo> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  return {
    escribir: async (ruta, datos) =>
      (
        await Filesystem.writeFile({
          path: ruta,
          data: datos,
          directory: Directory.Cache,
          recursive: true,
        })
      ).uri,
    retirar: (ruta) => Filesystem.deleteFile({ path: ruta, directory: Directory.Cache }),
    limpiar: async () => {
      try {
        await Filesystem.rmdir({ path: DIRECTORIO, directory: Directory.Cache, recursive: true });
      } catch (error) {
        if (!(
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'OS-PLUG-FILE-0008'
        ))
          throw new Error('No se pudo retirar la copia temporal del PDF.', { cause: error });
      }
    },
    compartir: async (uri, dialogo) => {
      const { Share } = await import('@capacitor/share');
      try {
        await Share.share({
          files: [uri],
          ...(dialogo ?? { title: 'Documento de Núcleo', dialogTitle: 'Compartir PDF' }),
        });
        return 'compartido';
      } catch (error) {
        // Share 8.0.3 identifica así el cierre del selector sin elegir aplicación.
        if (
          typeof error === 'object' &&
          error !== null &&
          'message' in error &&
          error.message === 'Share canceled'
        )
          return 'cancelado';
        throw new Error('No se pudo abrir el selector para compartir.', { cause: error });
      }
    },
  };
}

let puerto: Promise<PuertoPdfNativo> | undefined;
let generacion = 0;
function obtener() {
  puerto ??= cargarPuertoPdfNativo().catch(() => {
    puerto = undefined;
    throw new Error('No se pudo abrir el selector de Android.');
  });
  return puerto;
}

export async function limpiarPdfNativos(
  nativo = Capacitor.isNativePlatform(),
  usar?: PuertoPdfNativo,
): Promise<void> {
  if (!nativo) return;
  generacion++;
  try {
    await (usar ?? (await obtener())).limpiar();
  } catch {
    throw new Error(
      'No se pudieron retirar los PDF temporales del dispositivo. Vuelve a abrir la app.',
    );
  }
}

async function compartirTemporalNativo(
  archivo: {
    contenido: Blob;
    nombre: string;
    validar: (contenido: Blob) => void | Promise<unknown>;
    dialogo?: DialogoCompartir;
  },
  vigente: () => boolean,
  usar?: PuertoPdfNativo,
): Promise<'compartido' | 'cancelado'> {
  const revision = generacion;
  let ruta: string | undefined,
    acceso: PuertoPdfNativo | undefined,
    conservado = false;
  const comprobar = () => {
    if (revision !== generacion || !vigente())
      throw new DOMException('La vista cambió.', 'AbortError');
  };
  try {
    comprobar();
    await archivo.validar(archivo.contenido);
    comprobar();
    acceso = usar ?? (await obtener());
    comprobar();
    const bytes = new Uint8Array(await archivo.contenido.arrayBuffer());
    comprobar();
    let texto = '';
    for (let i = 0; i < bytes.length; i += 16384)
      texto += String.fromCharCode(...bytes.subarray(i, i + 16384));
    ruta = `${DIRECTORIO}/${crypto.randomUUID()}-${archivo.nombre}`;
    const uri = await acceso.escribir(ruta, btoa(texto));
    comprobar();
    const resultado = archivo.dialogo
      ? await acceso.compartir(uri, archivo.dialogo)
      : await acceso.compartir(uri);
    conservado = resultado === 'compartido' && revision === generacion;
    return resultado;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelado';
    const tipo = archivo.dialogo ? 'la copia de datos' : 'el PDF';
    throw new Error(`No se pudo compartir ${tipo}. Revisa la vista y vuelve a intentar.`, {
      cause: error,
    });
  } finally {
    if (ruta && acceso && !conservado) await acceso.retirar(ruta).catch(() => undefined);
  }
}

export function compartirPdfNativo(
  archivo: ArchivoPdf,
  vigente: () => boolean,
  usar?: PuertoPdfNativo,
) {
  return compartirTemporalNativo(
    {
      contenido: archivo.contenido,
      nombre: nombrePdf(archivo.nombre.replace(/\.pdf$/i, '')),
      validar: validarPdf,
    },
    vigente,
    usar,
  );
}

export function compartirExportacionNativa(
  contenido: Blob,
  vigente: () => boolean,
  usar?: PuertoPdfNativo,
) {
  return compartirTemporalNativo(
    {
      contenido,
      nombre: NOMBRE_EXPORTACION_NEGOCIO,
      validar: (archivo) => {
        if (archivo.type.split(';')[0] !== 'application/json' || archivo.size === 0)
          throw new Error('La copia de datos no es válida.');
      },
      dialogo: { title: 'Datos del negocio', dialogTitle: 'Compartir copia de datos' },
    },
    vigente,
    usar,
  );
}
