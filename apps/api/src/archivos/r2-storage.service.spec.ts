import { describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { crearId } from 'shared';
import { validarEntorno } from '../config/entorno.js';
import { R2StorageService } from './r2-storage.service.js';
import { ErrorStorage, MAX_BYTES_OBJETO, ANTIGUEDAD_LIMPIEZA_MS } from './storage.service.js';

const cuenta = 'a'.repeat(32);
const entornoR2 = validarEntorno({
  R2_ACCOUNT_ID: cuenta,
  R2_ACCESS_KEY_ID: 'AKIAEJEMPLO0000000',
  R2_SECRET_ACCESS_KEY: 's'.repeat(64),
  R2_BUCKET: 'nucleo-archivos-prueba',
});

type Respuestas = Map<string, unknown[]>;

class R2DePrueba extends R2StorageService {
  readonly comandos: string[] = [];
  readonly configuraciones: object[] = [];
  private readonly respuestas: Respuestas = new Map();
  private readonly fallos: Map<string, Error> = new Map();

  protected override async enviar<T>(comando: object): Promise<T> {
    const nombre = comando.constructor.name;
    this.comandos.push(nombre);
    this.configuraciones.push(comando);
    const fallo = this.fallos.get(nombre);
    if (fallo) throw fallo;
    const cola = this.respuestas.get(nombre) ?? [];
    return cola.shift() as T;
  }

  responder(comando: string, respuestas: unknown[]): void {
    this.respuestas.set(comando, respuestas);
  }

  fallar(comando: string, error: Error): void {
    this.fallos.set(comando, error);
  }
}

function servicio(): R2DePrueba {
  return new R2DePrueba(new ConfigService(entornoR2));
}

async function codigo(promesa: Promise<unknown>, esperado: ErrorStorage['codigo']): Promise<void> {
  await expect(promesa).rejects.toMatchObject({ name: 'ErrorStorage', codigo: esperado });
}

function cuerpo(bytes: Uint8Array): { Body: { transformToByteArray: () => Promise<Uint8Array> } } {
  return { Body: { transformToByteArray: () => Promise.resolve(bytes) } };
}

describe('almacenamiento privado en Cloudflare R2', () => {
  it('valida las variables de R2 juntas o ninguna', () => {
    expect(validarEntorno({}).R2_BUCKET).toBeUndefined();
    expect(() =>
      validarEntorno({ R2_BUCKET: 'nucleo-archivos-prueba', R2_ACCOUNT_ID: cuenta }),
    ).toThrow('Configuración de entorno inválida en: R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.');
  });

  it('guarda con clave inmutable, hash y tamaño exactos', async () => {
    const storage = servicio();
    const entrada = Buffer.from([0, 10, 255, 12]);
    const empresa = crearId();
    const objeto = await storage.guardar(empresa, entrada);
    expect(objeto.clave).toMatch(new RegExp(`^${empresa}/[a-f0-9-]{36}$`));
    expect(objeto.tamano_bytes).toBe(4n);
    expect(objeto.sha256).toBe(createHash('sha256').update(entrada).digest('hex'));
    expect(storage.comandos).toEqual(['PutObjectCommand']);
    expect((storage.configuraciones[0] as unknown as { input: { Key: string } }).input.Key).toBe(
      objeto.clave,
    );
  });

  it('rechaza empresa inválida, contenido vacío o mayor al máximo sin llamar a R2', async () => {
    const storage = servicio();
    await codigo(storage.guardar('NO-ES-ID', Buffer.from('datos')), 'CLAVE_INVALIDA');
    await codigo(storage.guardar(crearId(), Buffer.alloc(0)), 'CLAVE_INVALIDA');
    await codigo(storage.guardar(crearId(), Buffer.alloc(MAX_BYTES_OBJETO + 1)), 'CLAVE_INVALIDA');
    expect(storage.comandos).toEqual([]);
  });

  it('lee los bytes exactos del objeto solicitado', async () => {
    const storage = servicio();
    const empresa = crearId();
    const bytes = new Uint8Array([1, 2, 3]);
    storage.responder('GetObjectCommand', [cuerpo(bytes)]);
    const clave = `${empresa}/${crearId()}`;
    expect(await storage.leer(empresa, clave)).toEqual(Buffer.from(bytes));
  });

  it('traduce objeto ausente y cuerpo vacío a los errores del contrato', async () => {
    const storage = servicio();
    const empresa = crearId();
    const clave = `${empresa}/${crearId()}`;
    storage.fallar('GetObjectCommand', Object.assign(new Error('nada'), { name: 'NoSuchKey' }));
    await codigo(storage.leer(empresa, clave), 'NO_ENCONTRADO');
    const otro = servicio();
    otro.responder('GetObjectCommand', [cuerpo(new Uint8Array(0))]);
    await codigo(otro.leer(empresa, clave), 'NO_DISPONIBLE');
  });

  it('rechaza claves mal formadas sin salir a la red', async () => {
    const storage = servicio();
    const empresa = crearId();
    await codigo(storage.leer(empresa, 'otra-empresa/escapes'), 'CLAVE_INVALIDA');
    await codigo(storage.leer(empresa, `${empresa}/ruta/larga`), 'CLAVE_INVALIDA');
    await codigo(storage.leer(empresa, `${empresa}/${crearId().toUpperCase()}`), 'CLAVE_INVALIDA');
    await codigo(storage.eliminar(empresa, 'solo-una-parte'), 'CLAVE_INVALIDA');
    expect(storage.comandos).toEqual([]);
  });

  it('elimina sin fallar cuando el objeto ya no existe', async () => {
    const storage = servicio();
    const empresa = crearId();
    const clave = `${empresa}/${crearId()}`;
    await expect(storage.eliminar(empresa, clave)).resolves.toBeUndefined();
    const otro = servicio();
    otro.fallar('DeleteObjectCommand', new Error('red caída'));
    await codigo(otro.eliminar(empresa, clave), 'NO_DISPONIBLE');
  });

  it('recorre candidatos vigentes, filtra claves y fechas, y pagina', async () => {
    const storage = servicio();
    const corte = new Date(Date.now() - ANTIGUEDAD_LIMPIEZA_MS);
    const empresa = crearId();
    const haceDosDias = new Date(corte.getTime() - 24 * 60 * 60 * 1000);
    const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000);
    storage.responder('ListObjectsV2Command', [
      {
        IsTruncated: true,
        NextContinuationToken: 'siguiente',
        Contents: [
          { Key: `${empresa}/${crearId()}`, LastModified: haceDosDias },
          { Key: `${empresa}/${crearId()}`, LastModified: haceUnaHora },
          { Key: `${empresa}/sin-uuid`, LastModified: haceDosDias },
          { Key: 'rueda-suelta', LastModified: haceDosDias },
          { Key: `${empresa}/${crearId()}` },
        ],
      },
      {
        IsTruncated: false,
        Contents: [{ Key: `${empresa}/${crearId()}`, LastModified: haceDosDias }],
      },
    ]);
    const encontrados: string[] = [];
    for await (const candidato of storage.candidatosParaLimpieza(corte)) {
      encontrados.push(candidato.clave);
      expect(candidato.empresa_id).toBe(empresa);
    }
    expect(encontrados).toHaveLength(2);
    expect(storage.comandos.filter((c) => c === 'ListObjectsV2Command')).toHaveLength(2);
  });

  it('rechaza un corte de limpieza demasiado reciente', async () => {
    const storage = servicio();
    const reciente = new Date(Date.now() - 60 * 1000);
    const recorrer = async () => {
      for await (const candidato of storage.candidatosParaLimpieza(reciente)) {
        throw new Error(`no debió entregar candidatos: ${candidato.clave}`);
      }
    };
    await expect(recorrer()).rejects.toMatchObject({
      name: 'ErrorStorage',
      codigo: 'CLAVE_INVALIDA',
    });
    expect(storage.comandos).toEqual([]);
  });
});
