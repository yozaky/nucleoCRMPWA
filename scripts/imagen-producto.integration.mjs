import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/archivos/imagen-producto.service.js')} */
const { ProcesadorImagenProducto } = requireApi('./dist/archivos/imagen-producto.service.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/common/index.js')} */
const { HttpException } = requireApi('@nestjs/common');
const procesador = new ProcesadorImagenProducto();

/** @param {Buffer} entrada @param {number} estado */
async function comprobarRechazo(entrada, estado) {
  await assert.rejects(procesador.procesar(entrada), (error) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), estado);
    assert.equal(error.cause, undefined);
    assert.doesNotMatch(JSON.stringify(error.getResponse()), /metadato-sintetico-privado/);
    return true;
  });
}

/** @param {string} tipo @param {Buffer} datos */
function chunkPng(tipo, datos) {
  const salida = Buffer.alloc(datos.length + 12);
  salida.writeUInt32BE(datos.length);
  salida.write(tipo, 4, 'ascii');
  datos.copy(salida, 8);
  let crc = 0xffffffff;
  for (const byte of salida.subarray(4, salida.length - 4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  salida.writeUInt32BE((crc ^ 0xffffffff) >>> 0, salida.length - 4);
  return salida;
}

/** @param {Buffer} png */
function pixelesComprimidos(png) {
  const partes = [];
  for (let posicion = 8; posicion + 12 <= png.length;) {
    const longitud = png.readUInt32BE(posicion);
    if (png.toString('ascii', posicion + 4, posicion + 8) === 'IDAT')
      partes.push(png.subarray(posicion + 8, posicion + 8 + longitud));
    posicion += longitud + 12;
  }
  return Buffer.concat(partes);
}

async function crearApng() {
  const cuadros = await Promise.all(
    ['#ffffff', '#000000'].map((background) =>
      sharp({ create: { width: 2, height: 2, channels: 3, background } })
        .png()
        .toBuffer(),
    ),
  );
  const primero = cuadros[0];
  const segundo = cuadros[1];
  assert.ok(primero && segundo);
  const control = Buffer.alloc(8);
  control.writeUInt32BE(2, 0);
  /** @param {number} secuencia */
  function controlCuadro(secuencia) {
    const datos = Buffer.alloc(26);
    datos.writeUInt32BE(secuencia, 0);
    datos.writeUInt32BE(2, 4);
    datos.writeUInt32BE(2, 8);
    datos.writeUInt16BE(1, 20);
    datos.writeUInt16BE(10, 22);
    return chunkPng('fcTL', datos);
  }
  const secuencia = Buffer.alloc(4);
  secuencia.writeUInt32BE(2);
  return Buffer.concat([
    primero.subarray(0, 33),
    chunkPng('acTL', control),
    controlCuadro(0),
    chunkPng('IDAT', pixelesComprimidos(primero)),
    controlCuadro(1),
    chunkPng('fdAT', Buffer.concat([secuencia, pixelesComprimidos(segundo)])),
    chunkPng('IEND', Buffer.alloc(0)),
  ]);
}

for (const formato of /** @type {const} */ (['jpeg', 'png', 'webp'])) {
  test(`el build carga file-type ESM y regenera bytes reales de ${formato}`, async () => {
    const entrada = await sharp({
      create: { width: 1200, height: 600, channels: 4, background: '#1b496580' },
    })
      .toFormat(formato)
      .toBuffer();
    const salida = await procesador.procesar(entrada);
    assert.equal(salida.mime, 'image/webp');
    assert.ok(salida.imagen.length <= 150 * 1024);
    assert.ok(salida.miniatura.length <= 30 * 1024);
    for (const [imagen, maximo] of [
      /** @type {const} */ ([salida.imagen, 1024]),
      /** @type {const} */ ([salida.miniatura, 200]),
    ]) {
      const metadatos = await sharp(imagen).metadata();
      assert.equal(metadatos.format, 'webp');
      assert.ok(metadatos.width <= maximo && metadatos.height <= maximo);
      assert.equal(metadatos.exif, undefined);
      assert.equal(metadatos.icc, undefined);
    }
  });
}

test('el detector real rechaza SVG, GIF, AVIF, ejecutables y contenido desconocido', async () => {
  const imagen = sharp({
    create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
  });
  for (const entrada of [
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>'),
    await imagen.clone().gif().toBuffer(),
    await imagen.clone().avif({ effort: 0 }).toBuffer(),
    Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100)]),
    Buffer.from('metadato-sintetico-privado'),
    Buffer.alloc(0),
  ])
    await comprobarRechazo(entrada, 415);
});

test('rechaza PNG/JPEG/WebP truncados aunque el detector reconozca sus firmas', async () => {
  for (const formato of /** @type {const} */ (['jpeg', 'png', 'webp'])) {
    const entrada = await sharp({
      create: { width: 100, height: 100, channels: 3, background: '#1b4965' },
    })
      .toFormat(formato)
      .toBuffer();
    await comprobarRechazo(entrada.subarray(0, Math.floor(entrada.length / 2)), 400);
  }
});

test('el servicio completo rechaza APNG y WebP con varios cuadros', async () => {
  await comprobarRechazo(await crearApng(), 415);
  const pixeles = Buffer.concat([Buffer.alloc(4 * 4 * 3, 0), Buffer.alloc(4 * 4 * 3, 255)]);
  const webp = await sharp(pixeles, {
    raw: { width: 4, height: 8, channels: 3, pageHeight: 4 },
  })
    .webp({ loop: 0, delay: [100, 100] })
    .toBuffer();
  await comprobarRechazo(webp, 415);
});

test('ArchivosModule resuelve configuración, puerto de disco y procesador reales', async () => {
  /** @type {typeof import('../apps/api/node_modules/@nestjs/testing/index.js')} */
  const { Test } = requireApi('@nestjs/testing');
  /** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */
  const { ConfigModule } = requireApi('@nestjs/config');
  /** @type {typeof import('../apps/api/src/archivos/archivos.module.js')} */
  const { ArchivosModule } = requireApi('./dist/archivos/archivos.module.js');
  /** @type {typeof import('../apps/api/src/archivos/storage.service.js')} */
  const { StorageService } = requireApi('./dist/archivos/storage.service.js');
  const raizTemporal = path.join(RAIZ_REPOSITORIO, 'tmp');
  await mkdir(raizTemporal, { recursive: true });
  const directorio = await mkdtemp(path.join(raizTemporal, 'imagen-producto-'));
  const modulo = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        skipProcessEnv: true,
        load: [() => ({ STORAGE_DIR: directorio })],
      }),
      ArchivosModule,
    ],
  }).compile();
  try {
    const storage = modulo.get(StorageService);
    const servicio = modulo.get(ProcesadorImagenProducto);
    const entrada = await sharp({
      create: { width: 40, height: 20, channels: 3, background: '#1b4965' },
    })
      .png()
      .toBuffer();
    const salida = await servicio.procesar(entrada);
    const empresa = '0199b4f8-0000-7000-8000-000000000001';
    for (const bytes of [salida.imagen, salida.miniatura]) {
      const objeto = await storage.guardar(empresa, bytes);
      assert.equal(objeto.tamano_bytes, BigInt(bytes.length));
      assert.equal(objeto.sha256, createHash('sha256').update(bytes).digest('hex'));
      assert.deepEqual(await storage.leer(empresa, objeto.clave), bytes);
      await storage.eliminar(empresa, objeto.clave);
    }
  } finally {
    await modulo.close();
    const relativa = path.relative(raizTemporal, directorio);
    assert.ok(relativa !== '' && !relativa.startsWith('..') && !path.isAbsolute(relativa));
    await rm(directorio, { recursive: true, force: true });
  }
});
