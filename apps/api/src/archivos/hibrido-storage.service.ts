import { Injectable, Logger } from '@nestjs/common';
import { crearId } from 'shared';
import { DiscoStorageService } from './disco-storage.service.js';
import { R2StorageService } from './r2-storage.service.js';
import {
  ErrorStorage,
  StorageService,
  type ObjetoCandidato,
  type ObjetoGuardado,
} from './storage.service.js';

/**
 * El disco del contenedor es la copia principal y R2 el respaldo por si el volumen
 * se pierde. La clave nace una sola vez aquí y es la misma en ambos destinos; un
 * respaldo que falle nunca regresa la escritura local, solo deja aviso en el registro
 * y no se reintenta solo.
 */
@Injectable()
export class HibridoStorageService extends StorageService {
  private readonly logger = new Logger('HibridoStorageService');

  constructor(
    private readonly disco: DiscoStorageService,
    private readonly respaldo: R2StorageService,
  ) {
    super();
  }

  async guardar(empresa_id: string, contenido: Buffer): Promise<ObjetoGuardado> {
    const clave = `${empresa_id}/${crearId()}`;
    const guardado = await this.disco.escribir(empresa_id, clave, contenido);
    await this.respaldo.escribir(empresa_id, clave, contenido).catch(() => {
      this.logger.warn('No se pudo respaldar el archivo en R2; el disco conserva la copia.');
    });
    return guardado;
  }

  async leer(empresa_id: string, clave: string): Promise<Buffer> {
    try {
      return await this.disco.leer(empresa_id, clave);
    } catch (falloDisco: unknown) {
      if (!(falloDisco instanceof ErrorStorage) || falloDisco.codigo === 'CLAVE_INVALIDA')
        throw falloDisco;
      try {
        const contenido = await this.respaldo.leer(empresa_id, clave);
        // Re-materializa en disco para que las siguientes lecturas vuelvan a ser locales.
        await this.disco.escribir(empresa_id, clave, contenido).catch(() => undefined);
        return contenido;
      } catch (falloRespaldo: unknown) {
        if (
          falloDisco.codigo === 'NO_ENCONTRADO' &&
          falloRespaldo instanceof ErrorStorage &&
          falloRespaldo.codigo === 'NO_ENCONTRADO'
        ) {
          throw new ErrorStorage('NO_ENCONTRADO');
        }
        throw new ErrorStorage('NO_DISPONIBLE');
      }
    }
  }

  /** Intenta ambos destinos aunque uno falle; el error del disco es el que se reporta. */
  async eliminar(empresa_id: string, clave: string): Promise<void> {
    const falloDisco = await this.disco.eliminar(empresa_id, clave).then(
      () => undefined,
      (error: unknown) => error,
    );
    await this.respaldo.eliminar(empresa_id, clave).catch(() => {
      this.logger.warn('No se pudo retirar el respaldo en R2; la limpieza lo reintentará.');
    });
    if (falloDisco !== undefined) throw falloDisco;
  }

  /** El disco es la fuente de verdad; el respaldo solo conserva lo que el disco tuvo. */
  async *candidatosParaLimpieza(antesDe: Date): AsyncIterable<ObjetoCandidato> {
    yield* this.disco.candidatosParaLimpieza(antesDe);
  }
}
