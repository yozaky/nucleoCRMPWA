import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { crearId } from 'shared';
import { validarEntorno } from '../config/entorno.js';
import { DiscoStorageService, RAIZ_STORAGE_LOCAL } from './disco-storage.service.js';
import { ErrorStorage, MAX_BYTES_OBJETO } from './storage.service.js';

const empresa = crearId();
const otraEmpresa = crearId();
let temporal: string;
let directorio: string;
let storage: DiscoStorageService;

function servicio(ruta: string): DiscoStorageService {
  return new DiscoStorageService(new ConfigService(validarEntorno({ STORAGE_DIR: ruta })));
}

async function codigo(promesa: Promise<unknown>, esperado: ErrorStorage['codigo']): Promise<void> {
  await expect(promesa).rejects.toMatchObject({ name: 'ErrorStorage', codigo: esperado });
}

beforeEach(async () => {
  const base = join(RAIZ_STORAGE_LOCAL, 'tmp');
  await fs.mkdir(base, { recursive: true });
  temporal = await fs.mkdtemp(join(base, 'storage-prueba-'));
  directorio = join(temporal, 'objetos');
  storage = servicio(directorio);
});

afterEach(async () => {
  // La limpieza solo alcanza el directorio sintético recién creado dentro del repositorio.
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

describe('almacenamiento privado en disco', () => {
  it('inicia sin escribir y resuelve la configuración relativa desde el repositorio', async () => {
    await expect(fs.lstat(directorio)).rejects.toMatchObject({ code: 'ENOENT' });
    storage = servicio(relative(RAIZ_STORAGE_LOCAL, directorio));
    const objeto = await storage.guardar(empresa, Buffer.from('datos sintéticos'));
    expect(await fs.readFile(join(directorio, objeto.clave))).toEqual(
      Buffer.from('datos sintéticos'),
    );
    expect(await storage.leer(empresa, objeto.clave)).toEqual(Buffer.from('datos sintéticos'));
  });

  it('genera objetos diferentes e inmutables con bytes y SHA-256 exactos', async () => {
    const entrada = Buffer.from([0, 10, 255, 12]);
    const primero = await storage.guardar(empresa, entrada);
    const segundo = await storage.guardar(empresa, entrada);
    expect(primero.clave).not.toBe(segundo.clave);
    expect(primero.clave).toMatch(new RegExp(`^${empresa}/[a-f0-9-]{36}$`));
    expect(primero.tamano_bytes).toBe(4n);
    expect(primero.sha256).toBe(createHash('sha256').update(entrada).digest('hex'));
    expect(await storage.leer(empresa, primero.clave)).toEqual(entrada);
    expect(await storage.leer(empresa, segundo.clave)).toEqual(entrada);
    if (process.platform !== 'win32') {
      expect((await fs.stat(join(directorio, primero.clave))).mode & 0o777).toBe(0o600);
      expect((await fs.stat(dirname(join(directorio, primero.clave)))).mode & 0o777).toBe(0o700);
    }
  });

  it('conserva una copia de entrada ante cambios del llamador durante la escritura', async () => {
    const entrada = Buffer.from('contenido sintético');
    const esperado = Buffer.from(entrada);
    const pendiente = storage.guardar(empresa, entrada);
    entrada.fill(0);
    const objeto = await pendiente;
    expect(await storage.leer(empresa, objeto.clave)).toEqual(esperado);
    expect(objeto.sha256).toBe(createHash('sha256').update(esperado).digest('hex'));
  });

  it('impide leer o eliminar un objeto con otra empresa', async () => {
    const objeto = await storage.guardar(empresa, Buffer.from('dato privado sintético'));
    await codigo(storage.leer(otraEmpresa, objeto.clave), 'CLAVE_INVALIDA');
    await codigo(storage.eliminar(otraEmpresa, objeto.clave), 'CLAVE_INVALIDA');
    expect(await storage.leer(empresa, objeto.clave)).toEqual(
      Buffer.from('dato privado sintético'),
    );
  });

  it('retira únicamente el objeto indicado y permite repetir la retirada', async () => {
    const primero = await storage.guardar(empresa, Buffer.from('primero'));
    const segundo = await storage.guardar(empresa, Buffer.from('segundo'));
    await storage.eliminar(empresa, primero.clave);
    await storage.eliminar(empresa, primero.clave);
    await codigo(storage.leer(empresa, primero.clave), 'NO_ENCONTRADO');
    expect(await storage.leer(empresa, segundo.clave)).toEqual(Buffer.from('segundo'));
  });

  it('la consulta o retirada de un ausente no crea directorios', async () => {
    const clave = `${empresa}/${crearId()}`;
    await codigo(storage.leer(empresa, clave), 'NO_ENCONTRADO');
    await storage.eliminar(empresa, clave);
    await expect(fs.lstat(directorio)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each(['', '../archivo', '/etc/passwd', 'C:\\archivo', '..', 'file:///archivo', '%2e%2e'])(
    'rechaza referencias de ruta arbitrarias: %s',
    async (clave) => {
      await codigo(storage.leer(empresa, clave), 'CLAVE_INVALIDA');
      await codigo(storage.eliminar(empresa, `${empresa}/${clave}`), 'CLAVE_INVALIDA');
      await expect(fs.lstat(directorio)).rejects.toMatchObject({ code: 'ENOENT' });
    },
  );

  it('rechaza empresa inválida, separadores adicionales y objetos vacíos o mayores al máximo', async () => {
    await codigo(storage.guardar('../empresa', Buffer.from('dato')), 'CLAVE_INVALIDA');
    await codigo(
      storage.guardar('0199B4F8-0000-7000-8000-000000000001', Buffer.from('dato')),
      'CLAVE_INVALIDA',
    );
    await codigo(storage.guardar(empresa, Buffer.alloc(0)), 'CLAVE_INVALIDA');
    await codigo(storage.guardar(empresa, Buffer.alloc(MAX_BYTES_OBJETO + 1)), 'CLAVE_INVALIDA');
    for (const clave of [
      `${empresa}/${crearId()}/extra`,
      `${empresa}\\${crearId()}`,
      `${empresa}/.`,
    ]) {
      await codigo(storage.leer(empresa, clave), 'CLAVE_INVALIDA');
    }
  });

  it('rechaza una raíz del sistema, el repositorio o una ruta relativa que escape de él', () => {
    expect(() => servicio(RAIZ_STORAGE_LOCAL)).toThrow(ErrorStorage);
    expect(() => servicio(resolve(RAIZ_STORAGE_LOCAL, '/'))).toThrow(ErrorStorage);
    expect(() => servicio('../fuera')).toThrow(ErrorStorage);
    if (process.platform === 'win32') {
      const otraUnidad = RAIZ_STORAGE_LOCAL[0]?.toUpperCase() === 'D' ? 'E' : 'D';
      expect(() => servicio(`${otraUnidad}:objetos`)).toThrow(ErrorStorage);
    }
  });

  it('oculta rutas y errores del sistema cuando un directorio esperado es un archivo', async () => {
    await fs.writeFile(directorio, 'obstáculo sintético');
    const resultado = await storage
      .guardar(empresa, Buffer.from('dato'))
      .catch((error: unknown) => error);
    expect(resultado).toBeInstanceOf(ErrorStorage);
    expect(resultado).toMatchObject({ codigo: 'NO_DISPONIBLE' });
    expect(JSON.stringify(resultado)).not.toContain(directorio);
    if (!(resultado instanceof ErrorStorage)) throw new Error('Falta el error seguro.');
    expect(resultado.cause).toBeUndefined();
    expect(resultado.message).not.toContain(temporal);
    expect(await fs.readFile(directorio, 'utf8')).toBe('obstáculo sintético');
  });

  it('rechaza un directorio de empresa sustituido por una unión o enlace', async () => {
    const objeto = await storage.guardar(empresa, Buffer.from('dato'));
    const real = join(temporal, 'destino-enlace');
    await fs.rename(join(directorio, empresa), real);
    await fs.symlink(
      real,
      join(directorio, empresa),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await codigo(storage.guardar(empresa, Buffer.from('nuevo')), 'NO_DISPONIBLE');
    await codigo(storage.leer(empresa, objeto.clave), 'NO_DISPONIBLE');
    await codigo(storage.eliminar(empresa, objeto.clave), 'NO_DISPONIBLE');
    expect(await fs.readdir(real)).toEqual([objeto.clave.split('/')[1]]);
  });

  it('rechaza un enlace duro para no leer ni retirar otro archivo del servidor', async () => {
    const objeto = await storage.guardar(empresa, Buffer.from('privado'));
    const destino = join(directorio, empresa, crearId());
    await fs.link(join(directorio, objeto.clave), destino);
    await codigo(storage.leer(empresa, objeto.clave), 'NO_DISPONIBLE');
    await codigo(storage.eliminar(empresa, objeto.clave), 'NO_DISPONIBLE');
    expect(await fs.readFile(destino, 'utf8')).toBe('privado');
  });

  it('rechaza objetos locales corruptos, directorios o tamaños fuera del límite', async () => {
    const objeto = await storage.guardar(empresa, Buffer.from('dato'));
    const ruta = join(directorio, objeto.clave);
    await fs.truncate(ruta, MAX_BYTES_OBJETO + 1);
    await codigo(storage.leer(empresa, objeto.clave), 'NO_DISPONIBLE');
    await fs.truncate(ruta, 0);
    await codigo(storage.leer(empresa, objeto.clave), 'NO_DISPONIBLE');
    await fs.unlink(ruta);
    await fs.mkdir(ruta);
    await codigo(storage.leer(empresa, objeto.clave), 'NO_DISPONIBLE');
    await codigo(storage.eliminar(empresa, objeto.clave), 'NO_DISPONIBLE');
  });

  it('limpia la escritura incompleta si falla la confirmación en disco', async () => {
    const abrir = fs.open;
    const espia = jest.spyOn(fs, 'open').mockImplementationOnce(async (...argumentos) => {
      const handle = await abrir(...argumentos);
      jest.spyOn(handle, 'sync').mockRejectedValueOnce(new Error('error sintético del sistema'));
      return handle;
    });
    try {
      await codigo(storage.guardar(empresa, Buffer.from('incompleto')), 'NO_DISPONIBLE');
      expect(await fs.readdir(join(directorio, empresa))).toEqual([]);
    } finally {
      espia.mockRestore();
    }
  });

  it('una colisión nunca sobrescribe ni limpia el objeto preexistente', async () => {
    const abrir = fs.open;
    let rutaExistente = '';
    const espia = jest.spyOn(fs, 'open').mockImplementationOnce(async (...argumentos) => {
      rutaExistente = String(argumentos[0]);
      await fs.writeFile(rutaExistente, 'preexistente sintético');
      return abrir(...argumentos);
    });
    try {
      await codigo(storage.guardar(empresa, Buffer.from('nuevo')), 'NO_DISPONIBLE');
      expect(await fs.readFile(rutaExistente, 'utf8')).toBe('preexistente sintético');
    } finally {
      espia.mockRestore();
    }
  });

  it('el mantenimiento enumera solo objetos canónicos de al menos 24 horas', async () => {
    const viejo = await storage.guardar(empresa, Buffer.from('viejo'));
    await storage.guardar(otraEmpresa, Buffer.from('reciente'));
    const fecha = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await fs.utimes(join(directorio, viejo.clave), fecha, fecha);
    await fs.writeFile(join(directorio, empresa, 'nombre-arbitrario'), 'ignorar');
    const corte = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const encontrados = [];
    for await (const objeto of storage.candidatosParaLimpieza(corte)) encontrados.push(objeto);
    expect(encontrados).toEqual([{ empresa_id: empresa, clave: viejo.clave }]);
    expect(await storage.leer(empresa, viejo.clave)).toEqual(Buffer.from('viejo'));
  });

  it('el mantenimiento rechaza cortes recientes y no crea directorios si el almacén está vacío', async () => {
    const recorrer = async (fecha: Date) => {
      const encontrados = [];
      for await (const objeto of storage.candidatosParaLimpieza(fecha)) encontrados.push(objeto);
      return encontrados;
    };
    await codigo(recorrer(new Date()), 'CLAVE_INVALIDA');
    await codigo(recorrer(new Date('invalida')), 'CLAVE_INVALIDA');
    await expect(recorrer(new Date(Date.now() - 48 * 60 * 60 * 1000))).resolves.toEqual([]);
    await expect(fs.lstat(directorio)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('el mantenimiento ignora uniones de empresa y objetos con enlaces duros', async () => {
    const objeto = await storage.guardar(empresa, Buffer.from('con enlace'));
    const fecha = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await fs.utimes(join(directorio, objeto.clave), fecha, fecha);
    await fs.link(join(directorio, objeto.clave), join(temporal, 'enlace-duro'));
    const destino = join(temporal, 'destino');
    await fs.mkdir(destino);
    await fs.symlink(
      destino,
      join(directorio, otraEmpresa),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const encontrados = [];
    for await (const candidato of storage.candidatosParaLimpieza(
      new Date(Date.now() - 24 * 60 * 60 * 1000),
    ))
      encontrados.push(candidato);
    expect(encontrados).toEqual([]);
  });
});
