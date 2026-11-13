import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { crearId } from 'shared';
import { validarEntorno } from '../config/entorno.js';
import { DiscoStorageService, RAIZ_STORAGE_LOCAL } from './disco-storage.service.js';
import { HibridoStorageService } from './hibrido-storage.service.js';
import { R2StorageService } from './r2-storage.service.js';
import { ErrorStorage, MAX_BYTES_OBJETO } from './storage.service.js';

const empresa = crearId();
let temporal: string;
let directorio: string;
let disco: DiscoStorageService;

const entornoR2 = validarEntorno({
  R2_ACCOUNT_ID: 'a'.repeat(32),
  R2_ACCESS_KEY_ID: 'AKIAEJEMPLO0000000',
  R2_SECRET_ACCESS_KEY: 's'.repeat(64),
  R2_BUCKET: 'nucleo-archivos-prueba',
});

/** Sustituye la red: cubo en memoria, registra comandos y permite forzar fallos. */
class R2DePrueba extends R2StorageService {
  readonly comandos: string[] = [];
  private readonly objetos = new Map<string, Buffer>();
  private readonly fallos = new Map<string, Error>();

  protected override async enviar<T>(comando: object): Promise<T> {
    const nombre = comando.constructor.name;
    this.comandos.push(nombre);
    const fallo = this.fallos.get(nombre);
    if (fallo) throw fallo;
    if (nombre === 'PutObjectCommand') {
      const entrada = (comando as { input: { Key: string; Body: Buffer } }).input;
      this.objetos.set(entrada.Key, entrada.Body);
    } else if (nombre === 'GetObjectCommand') {
      const clave = (comando as { input: { Key: string } }).input.Key;
      const cuerpo = this.objetos.get(clave);
      if (!cuerpo) throw { name: 'NoSuchKey' };
      return {
        Body: { transformToByteArray: () => Promise.resolve(cuerpo) },
      } as T;
    } else if (nombre === 'DeleteObjectCommand') {
      const clave = (comando as { input: { Key: string } }).input.Key;
      this.objetos.delete(clave);
    }
    return undefined as T;
  }

  fallar(comando: string, error: Error): void {
    this.fallos.set(comando, error);
  }
}

function hibrido(respaldo: R2StorageService): HibridoStorageService {
  return new HibridoStorageService(disco, respaldo);
}

async function codigo(promesa: Promise<unknown>, esperado: ErrorStorage['codigo']): Promise<void> {
  await expect(promesa).rejects.toMatchObject({ name: 'ErrorStorage', codigo: esperado });
}

beforeEach(async () => {
  const base = join(RAIZ_STORAGE_LOCAL, 'tmp');
  await fs.mkdir(base, { recursive: true });
  temporal = await fs.mkdtemp(join(base, 'storage-hibrido-'));
  directorio = join(temporal, 'objetos');
  disco = new DiscoStorageService(
    new ConfigService(validarEntorno({ STORAGE_DIR: relative(RAIZ_STORAGE_LOCAL, directorio) })),
  );
});

afterEach(async () => {
  const desdeRaiz = relative(join(RAIZ_STORAGE_LOCAL, 'tmp'), resolve(temporal));
  if (
    !desdeRaiz ||
    isAbsolute(desdeRaiz) ||
    desdeRaiz.startsWith(`..${sep}`) ||
    desdeRaiz === '..'
  ) {
    throw new Error('La limpieza requiere un directorio de prueba dentro de tmp.');
  }
  await fs.rm(temporal, { recursive: true, force: true });
});

describe('almacenamiento híbrido con respaldo en R2', () => {
  it('guarda primero en disco y luego replica la misma clave en R2', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    const entrada = Buffer.from([1, 2, 3]);
    const objeto = await hibrido(respaldo).guardar(empresa, entrada);
    expect(objeto.sha256).toBe(createHash('sha256').update(entrada).digest('hex'));
    expect(respaldo.comandos).toEqual(['PutObjectCommand']);
    expect(await fs.readFile(join(directorio, objeto.clave))).toEqual(entrada);
  });

  it('un fallo del respaldo no impide la escritura local ni cambia el resultado', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    respaldo.fallar('PutObjectCommand', new Error('red caida'));
    const objeto = await hibrido(respaldo).guardar(empresa, Buffer.from('datos'));
    expect(await fs.readFile(join(directorio, objeto.clave))).toEqual(Buffer.from('datos'));
  });

  it('cae al respaldo cuando el disco no tiene el objeto y lo re-materializa', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    const servicio = hibrido(respaldo);
    const objeto = await servicio.guardar(empresa, Buffer.from('remoto'));
    // Retira la copia local: la siguiente lectura solo puede salir de R2.
    await disco.eliminar(empresa, objeto.clave);
    expect(await servicio.leer(empresa, objeto.clave)).toEqual(Buffer.from('remoto'));
    expect(await fs.readFile(join(directorio, objeto.clave))).toEqual(Buffer.from('remoto'));
  });

  it('propaga CLAVE_INVALIDA del disco sin tocar el respaldo', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    await codigo(hibrido(respaldo).leer('NO-ES-ID', 'NO-ES-ID/x'), 'CLAVE_INVALIDA');
    expect(respaldo.comandos).toEqual([]);
  });

  it('informa NO_ENCONTRADO solo cuando disco y respaldo carecen del objeto', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    const clave = `${empresa}/${crearId()}`;
    await codigo(hibrido(respaldo).leer(empresa, clave), 'NO_ENCONTRADO');
    respaldo.fallar(
      'GetObjectCommand',
      Object.assign(new Error('objeto ausente'), { name: 'NoSuchKey' }),
    );
    await codigo(hibrido(respaldo).leer(empresa, clave), 'NO_ENCONTRADO');
  });

  it('elimina en ambos destinos aunque el respaldo falle', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    respaldo.fallar('DeleteObjectCommand', new Error('red caida'));
    const objeto = await hibrido(respaldo).guardar(empresa, Buffer.from('datos'));
    await hibrido(respaldo).eliminar(empresa, objeto.clave);
    await codigo(disco.leer(empresa, objeto.clave), 'NO_ENCONTRADO');
  });

  it('rechaza contenido vacío o mayor al máximo antes de escribir en cualquier destino', async () => {
    const respaldo = new R2DePrueba(new ConfigService(entornoR2));
    const servicio = hibrido(respaldo);
    await codigo(servicio.guardar(empresa, Buffer.alloc(0)), 'CLAVE_INVALIDA');
    await codigo(servicio.guardar(empresa, Buffer.alloc(MAX_BYTES_OBJETO + 1)), 'CLAVE_INVALIDA');
    expect(respaldo.comandos).toEqual([]);
  });
});
