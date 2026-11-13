import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { crearId, idSchema } from 'shared';
import type { EntornoApi } from '../config/entorno.js';
import {
  ErrorStorage,
  ANTIGUEDAD_LIMPIEZA_MS,
  MAX_BYTES_OBJETO,
  StorageService,
  type ObjetoGuardado,
  type ObjetoCandidato,
} from './storage.service.js';

function esIdValido(valor: string): boolean {
  return idSchema.safeParse(valor).success && valor === valor.toLowerCase();
}

/** Cubo privado; los objetos solo salen por las rutas autenticadas de la API. */
@Injectable()
export class R2StorageService extends StorageService {
  private readonly cubo: string;
  private readonly cliente: S3Client;

  constructor(entorno: ConfigService<EntornoApi, true>) {
    super();
    const cuenta = entorno.get('R2_ACCOUNT_ID', { infer: true });
    const acceso = entorno.get('R2_ACCESS_KEY_ID', { infer: true });
    const secreto = entorno.get('R2_SECRET_ACCESS_KEY', { infer: true });
    const cubo = entorno.get('R2_BUCKET', { infer: true });
    // El esquema de entorno garantiza las cuatro juntas; el guardia evita construirla a medias.
    if (!cuenta || !acceso || !secreto || !cubo) throw new ErrorStorage('CLAVE_INVALIDA');
    this.cubo = cubo;
    this.cliente = new S3Client({
      region: 'auto',
      endpoint: `https://${cuenta}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: acceso, secretAccessKey: secreto },
    });
  }

  async guardar(empresa_id: string, contenido: Buffer): Promise<ObjetoGuardado> {
    return this.escribir(empresa_id, `${empresa_id}/${crearId()}`, contenido);
  }

  /** Escribe en una clave ya generada; lo usa el servicio híbrido para replicar su clave. */
  async escribir(empresa_id: string, clave: string, contenido: Buffer): Promise<ObjetoGuardado> {
    if (!esIdValido(empresa_id)) throw new ErrorStorage('CLAVE_INVALIDA');
    if (
      !Buffer.isBuffer(contenido) ||
      contenido.length === 0 ||
      contenido.length > MAX_BYTES_OBJETO
    ) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
    // La copia mantiene coherentes bytes y hash aunque el llamador modifique su buffer.
    const datos = Buffer.from(contenido);
    try {
      await this.enviar(new PutObjectCommand({ Bucket: this.cubo, Key: clave, Body: datos }));
      return {
        clave,
        tamano_bytes: BigInt(datos.length),
        sha256: createHash('sha256').update(datos).digest('hex'),
      };
    } catch {
      throw new ErrorStorage('NO_DISPONIBLE');
    }
  }

  async leer(empresa_id: string, clave: string): Promise<Buffer> {
    this.validarRuta(empresa_id, clave);
    try {
      const respuesta = await this.enviar<{
        Body?: { transformToByteArray: () => Promise<Uint8Array> } | undefined;
      }>(new GetObjectCommand({ Bucket: this.cubo, Key: clave }));
      if (!respuesta.Body) throw new ErrorStorage('NO_DISPONIBLE');
      const bytes = await respuesta.Body.transformToByteArray();
      if (bytes.length === 0 || bytes.length > MAX_BYTES_OBJETO) {
        throw new ErrorStorage('NO_DISPONIBLE');
      }
      return Buffer.from(bytes);
    } catch (error: unknown) {
      if (error instanceof ErrorStorage) throw error;
      if (esObjetoAusente(error)) throw new ErrorStorage('NO_ENCONTRADO');
      throw new ErrorStorage('NO_DISPONIBLE');
    }
  }

  /** DeleteObject responde exitoso aunque el objeto no exista: la operación es idempotente. */
  async eliminar(empresa_id: string, clave: string): Promise<void> {
    this.validarRuta(empresa_id, clave);
    try {
      await this.enviar(new DeleteObjectCommand({ Bucket: this.cubo, Key: clave }));
    } catch {
      throw new ErrorStorage('NO_DISPONIBLE');
    }
  }

  async *candidatosParaLimpieza(antesDe: Date): AsyncIterable<ObjetoCandidato> {
    const corte = antesDe.getTime();
    if (!Number.isFinite(corte) || corte > Date.now() - ANTIGUEDAD_LIMPIEZA_MS) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
    let token: string | undefined;
    try {
      do {
        const respuesta = await this.enviar<{
          Contents?: readonly { Key?: string; LastModified?: Date }[] | undefined;
          IsTruncated?: boolean | undefined;
          NextContinuationToken?: string | undefined;
        }>(
          new ListObjectsV2Command({
            Bucket: this.cubo,
            MaxKeys: 1000,
            ContinuationToken: token,
          }),
        );
        for (const objeto of respuesta.Contents ?? []) {
          const candidato = this.candidatoValido(objeto, corte);
          if (candidato) yield candidato;
        }
        token = respuesta.IsTruncated ? respuesta.NextContinuationToken : undefined;
      } while (token);
    } catch (error: unknown) {
      if (error instanceof ErrorStorage) throw error;
      throw new ErrorStorage('NO_DISPONIBLE');
    }
  }

  private candidatoValido(
    objeto: { Key?: string; LastModified?: Date } | undefined,
    corte: number,
  ): ObjetoCandidato | undefined {
    if (!objeto?.Key || !(objeto.LastModified instanceof Date)) return undefined;
    if (objeto.LastModified.getTime() > corte) return undefined;
    const partes = objeto.Key.split('/');
    if (partes.length !== 2 || !esIdValido(partes[0]!) || !esIdValido(partes[1]!)) return undefined;
    return { empresa_id: partes[0]!, clave: objeto.Key };
  }

  /** Misma forma de clave que el disco: una empresa válida y un id, sin nada más. */
  private validarRuta(empresa_id: string, clave: string): void {
    if (!esIdValido(empresa_id)) throw new ErrorStorage('CLAVE_INVALIDA');
    const partes = clave.split('/');
    if (partes.length !== 2 || partes[0] !== empresa_id || !esIdValido(partes[1]!)) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
  }

  /** Punto de sustitución en pruebas; en producción delega en el cliente S3. */
  protected async enviar<T>(comando: object): Promise<T> {
    return (await this.cliente.send(comando as never)) as T;
  }
}

function esObjetoAusente(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const nombre = (error as { name?: unknown }).name;
  if (nombre === 'NoSuchKey' || nombre === 'NotFound') return true;
  const estado = (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata?.httpStatusCode;
  return estado === 404;
}
