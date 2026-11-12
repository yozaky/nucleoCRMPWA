import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, opendir, unlink } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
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

export const RAIZ_STORAGE_LOCAL = resolve(__dirname, '../../../..');

function esCodigo(error: unknown, codigo: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === codigo;
}

function validarEmpresa(empresa: string): void {
  if (!idSchema.safeParse(empresa).success || empresa !== empresa.toLowerCase()) {
    throw new ErrorStorage('CLAVE_INVALIDA');
  }
}

/** Solo el proceso del servidor debe poder modificar el directorio configurado. */
@Injectable()
export class DiscoStorageService extends StorageService {
  private readonly directorio: string;

  constructor(entorno: ConfigService<EntornoApi, true>) {
    super();
    const configurado = entorno.get('STORAGE_DIR', { infer: true });
    this.directorio = resolve(RAIZ_STORAGE_LOCAL, configurado);
    const desdeRepositorio = relative(RAIZ_STORAGE_LOCAL, this.directorio);
    if (
      this.directorio === parse(this.directorio).root ||
      desdeRepositorio === '' ||
      (!isAbsolute(configurado) &&
        (isAbsolute(desdeRepositorio) ||
          desdeRepositorio === '..' ||
          desdeRepositorio.startsWith(`..${sep}`)))
    ) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
  }

  async guardar(empresa_id: string, contenido: Buffer): Promise<ObjetoGuardado> {
    return this.escribir(empresa_id, `${empresa_id}/${crearId()}`, contenido);
  }

  /** Escribe en una clave ya generada; lo usa el servicio híbrido para replicar su clave. */
  async escribir(empresa_id: string, clave: string, contenido: Buffer): Promise<ObjetoGuardado> {
    validarEmpresa(empresa_id);
    if (
      !Buffer.isBuffer(contenido) ||
      contenido.length === 0 ||
      contenido.length > MAX_BYTES_OBJETO
    ) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
    // La copia mantiene coherentes bytes y hash aunque el llamador modifique su buffer.
    const datos = Buffer.from(contenido);
    const ruta = this.ruta(empresa_id, clave);
    let archivo: FileHandle | undefined;
    let completo = false;
    try {
      await this.comprobarDirectorios(join(this.directorio, empresa_id), true);
      archivo = await open(ruta, 'wx', 0o600);
      await archivo.writeFile(datos);
      await archivo.sync();
      await archivo.close();
      archivo = undefined;
      completo = true;
      return {
        clave,
        tamano_bytes: BigInt(datos.length),
        sha256: createHash('sha256').update(datos).digest('hex'),
      };
    } catch {
      throw new ErrorStorage('NO_DISPONIBLE');
    } finally {
      // Solo limpia la ruta que esta invocación abrió de forma exclusiva.
      if (archivo) {
        await archivo.close().catch(() => undefined);
        if (!completo) await unlink(ruta).catch(() => undefined);
      }
    }
  }

  async leer(empresa_id: string, clave: string): Promise<Buffer> {
    const ruta = this.ruta(empresa_id, clave);
    let archivo: FileHandle | undefined;
    try {
      await this.comprobarDirectorios(join(this.directorio, empresa_id), false);
      const antes = await lstat(ruta);
      if (!antes.isFile() || antes.isSymbolicLink() || antes.nlink !== 1) {
        throw new ErrorStorage('NO_DISPONIBLE');
      }
      // O_NOFOLLOW no existe en Windows; lstat y el directorio privado siguen siendo necesarios.
      archivo = await open(ruta, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const estado = await archivo.stat();
      if (
        !estado.isFile() ||
        estado.nlink !== 1 ||
        estado.ino !== antes.ino ||
        estado.dev !== antes.dev ||
        estado.size === 0 ||
        estado.size > MAX_BYTES_OBJETO
      ) {
        throw new ErrorStorage('NO_DISPONIBLE');
      }
      // Lectura acotada aun si un proceso externo agranda el archivo tras stat.
      const contenido = Buffer.alloc(estado.size);
      let leidos = 0;
      while (leidos < contenido.length) {
        const { bytesRead } = await archivo.read(
          contenido,
          leidos,
          contenido.length - leidos,
          leidos,
        );
        if (bytesRead === 0) throw new ErrorStorage('NO_DISPONIBLE');
        leidos += bytesRead;
      }
      const extra = await archivo.read(Buffer.alloc(1), 0, 1, leidos);
      if (extra.bytesRead !== 0) throw new ErrorStorage('NO_DISPONIBLE');
      return contenido;
    } catch (error: unknown) {
      if (error instanceof ErrorStorage) throw error;
      throw new ErrorStorage(esCodigo(error, 'ENOENT') ? 'NO_ENCONTRADO' : 'NO_DISPONIBLE');
    } finally {
      await archivo?.close().catch(() => undefined);
    }
  }

  async eliminar(empresa_id: string, clave: string): Promise<void> {
    const ruta = this.ruta(empresa_id, clave);
    try {
      await this.comprobarDirectorios(join(this.directorio, empresa_id), false);
      const estado = await lstat(ruta);
      if (!estado.isFile() || estado.isSymbolicLink() || estado.nlink !== 1) {
        throw new ErrorStorage('NO_DISPONIBLE');
      }
      await unlink(ruta);
    } catch (error: unknown) {
      if (esCodigo(error, 'ENOENT')) return;
      if (error instanceof ErrorStorage) throw error;
      throw new ErrorStorage('NO_DISPONIBLE');
    }
  }

  private ruta(empresa: string, clave: string): string {
    validarEmpresa(empresa);
    const partes = clave.split('/');
    if (
      partes.length !== 2 ||
      partes[0] !== empresa ||
      !idSchema.safeParse(partes[1]).success ||
      partes[1] !== partes[1]?.toLowerCase()
    ) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
    return join(this.directorio, empresa, partes[1]!);
  }

  async *candidatosParaLimpieza(antesDe: Date): AsyncIterable<ObjetoCandidato> {
    const corte = antesDe.getTime();
    if (!Number.isFinite(corte) || corte > Date.now() - ANTIGUEDAD_LIMPIEZA_MS) {
      throw new ErrorStorage('CLAVE_INVALIDA');
    }
    try {
      await this.comprobarDirectorios(this.directorio, false);
      const empresas = await opendir(this.directorio);
      for await (const entrada of empresas) {
        if (!entrada.isDirectory() || entrada.isSymbolicLink()) continue;
        if (
          !idSchema.safeParse(entrada.name).success ||
          entrada.name !== entrada.name.toLowerCase()
        )
          continue;
        const empresa = entrada.name;
        const carpeta = join(this.directorio, empresa);
        await this.comprobarDirectorios(carpeta, false);
        const objetos = await opendir(carpeta);
        for await (const objeto of objetos) {
          if (!objeto.isFile() || objeto.isSymbolicLink()) continue;
          if (!idSchema.safeParse(objeto.name).success || objeto.name !== objeto.name.toLowerCase())
            continue;
          const clave = `${empresa}/${objeto.name}`;
          try {
            const estado = await lstat(this.ruta(empresa, clave));
            if (
              estado.isFile() &&
              !estado.isSymbolicLink() &&
              estado.nlink === 1 &&
              estado.mtimeMs <= corte
            ) {
              yield { empresa_id: empresa, clave };
            }
          } catch (error: unknown) {
            if (!esCodigo(error, 'ENOENT')) throw error;
          }
        }
      }
    } catch (error: unknown) {
      if (error instanceof ErrorStorage) throw error;
      if (!esCodigo(error, 'ENOENT')) throw new ErrorStorage('NO_DISPONIBLE');
    }
  }

  private async comprobarDirectorios(destino: string, crear: boolean): Promise<void> {
    const raiz = parse(destino).root;
    let actual = raiz;
    for (const segmento of relative(raiz, destino).split(sep)) {
      actual = join(actual, segmento);
      if (crear) {
        try {
          await mkdir(actual, { mode: 0o700 });
        } catch (error: unknown) {
          if (!esCodigo(error, 'EEXIST')) throw error;
        }
      }
      const estado = await lstat(actual);
      if (!estado.isDirectory() || estado.isSymbolicLink()) throw new ErrorStorage('NO_DISPONIBLE');
    }
  }
}
