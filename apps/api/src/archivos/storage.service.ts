/** Puerto de objetos privados; la autorización y la cuota pertenecen al dominio. */
export const MAX_BYTES_OBJETO = 10 * 1024 * 1024;
export const ANTIGUEDAD_LIMPIEZA_MS = 24 * 60 * 60 * 1000;

export interface ObjetoCandidato {
  readonly empresa_id: string;
  readonly clave: string;
}

export interface ObjetoGuardado {
  readonly clave: string;
  readonly tamano_bytes: bigint;
  readonly sha256: string;
}

export class ErrorStorage extends Error {
  constructor(readonly codigo: 'CLAVE_INVALIDA' | 'NO_ENCONTRADO' | 'NO_DISPONIBLE') {
    super(
      codigo === 'CLAVE_INVALIDA'
        ? 'La referencia del archivo no es válida.'
        : codigo === 'NO_ENCONTRADO'
          ? 'El archivo solicitado no está disponible.'
          : 'No pudimos acceder al almacenamiento. Intenta de nuevo más tarde.',
    );
    this.name = 'ErrorStorage';
  }
}

export abstract class StorageService {
  /** Genera una clave nueva e inmutable. Nunca recibe un nombre o ruta del usuario. */
  abstract guardar(empresa_id: string, contenido: Buffer): Promise<ObjetoGuardado>;
  abstract leer(empresa_id: string, clave: string): Promise<Buffer>;
  /** Idempotente si el objeto no existe; no retira directorios ni otros objetos. */
  abstract eliminar(empresa_id: string, clave: string): Promise<void>;
  /** Solo mantenimiento: objetos de al menos 24 h; comprobar referencias confirmadas antes de retirar. */
  abstract candidatosParaLimpieza(antesDe: Date): AsyncIterable<ObjetoCandidato>;
}
