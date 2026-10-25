import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { crearId } from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = requireApi('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = requireApi('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/archivos/disco-storage.service.js')} */
const { DiscoStorageService } = requireApi('./dist/archivos/disco-storage.service.js');
/** @type {typeof import('../apps/api/src/archivos/limpieza-archivos.service.js')} */
const { LimpiezaArchivosService } = requireApi('./dist/archivos/limpieza-archivos.service.js');
/** @type {typeof import('../apps/api/src/planes/contadores-limite.service.js')} */
const { ContadoresLimite } = requireApi('./dist/planes/contadores-limite.service.js');
/** @type {typeof import('../apps/api/src/planes/derechos.service.js')} */
const { DerechosService } = requireApi('./dist/planes/derechos.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */
const { ConfigService } = requireApi('@nestjs/config');
/** @type {typeof import('../apps/api/src/config/entorno.js')} */
const { validarEntorno } = requireApi('./dist/config/entorno.js');
let directorio = '';
/** @type {InstanceType<typeof DiscoStorageService>} */
let storage;

beforeEach(async () => {
  const base = path.join(RAIZ_REPOSITORIO, 'tmp');
  await fs.mkdir(base, { recursive: true });
  directorio = await fs.mkdtemp(path.join(base, 'mantenimiento-prueba-'));
  storage = new DiscoStorageService(new ConfigService(validarEntorno({ STORAGE_DIR: directorio })));
});
afterEach(async () => {
  const relativa = path.relative(path.join(RAIZ_REPOSITORIO, 'tmp'), directorio);
  assert.ok(relativa && !relativa.startsWith('..') && !path.isAbsolute(relativa));
  await fs.rm(directorio, { recursive: true, force: true });
});

async function cuenta() {
  const datos = await cuentaVerificada();
  const empresa = await empresaDelCorreo(datos.correo);
  assert.ok(empresa);
  return {
    usuario_id: String(empresa.usuario_id),
    empresa_id: String(empresa.id),
    membresia_id: String(empresa.membresia_id),
    rol: /** @type {const} */ ('dueno'),
  };
}

/** @template T @param {Awaited<ReturnType<typeof cuenta>>} identidad @param {()=>Promise<T>} accion */
function enEmpresa(identidad, accion) {
  return app.get(TenantContext).ejecutar(identidad, accion);
}

/** @param {string} empresa */
async function par(empresa) {
  return {
    imagen: await storage.guardar(empresa, Buffer.from('imagen sintética')),
    miniatura: await storage.guardar(empresa, Buffer.from('miniatura sintética')),
  };
}

/** @param {Awaited<ReturnType<typeof cuenta>>} identidad @param {Awaited<ReturnType<typeof par>>} archivos */
async function registrar(identidad, archivos) {
  return enEmpresa(identidad, () =>
    app.get(TenantContext).db.archivo.create({
      data: {
        empresa_id: identidad.empresa_id,
        categoria: 'producto',
        nombre_original: 'producto.webp',
        mime: 'image/webp',
        tamano_bytes: archivos.imagen.tamano_bytes,
        sha256: archivos.imagen.sha256,
        ruta_storage: archivos.imagen.clave,
        miniatura_ruta_storage: archivos.miniatura.clave,
        miniatura_tamano_bytes: archivos.miniatura.tamano_bytes,
        miniatura_sha256: archivos.miniatura.sha256,
        creado_por: identidad.membresia_id,
        subido_por: identidad.membresia_id,
      },
    }),
  );
}

/** @param {string[]} claves */
async function envejecer(claves) {
  const fecha = new Date(Date.now() - 48 * 60 * 60 * 1000);
  for (const clave of claves) await fs.utimes(path.join(directorio, clave), fecha, fecha);
}

function mantenimiento() {
  return new LimpiezaArchivosService(app.get(PrismaService), storage);
}

test('miniatura completa conserva RLS, versión y suma ambos tamaños exactos en cuota y suscripción', async () => {
  const a = await cuenta();
  const b = await cuenta();
  const archivos = await par(a.empresa_id);
  const fila = await registrar(a, archivos);
  await enEmpresa(a, async () => {
    const esperado = archivos.imagen.tamano_bytes + archivos.miniatura.tamano_bytes;
    assert.equal(await app.get(ContadoresLimite).contar('archivos_mb'), esperado);
    const resumen = await app.get(DerechosService).consultar();
    assert.equal(resumen.limites.archivos_mb.usado, `0.${esperado.toString().padStart(6, '0')}`);
    const cambio = await app
      .get(TenantContext)
      .db.archivo.update({ where: { id: fila.id }, data: { actualizado_por: a.membresia_id } });
    assert.equal(cambio.version, 2);
  });
  await enEmpresa(b, async () => {
    assert.equal(await app.get(ContadoresLimite).contar('archivos_mb'), 0n);
    assert.equal(await app.get(TenantContext).db.archivo.count({ where: { id: fila.id } }), 0);
  });
  const sinContexto = await cliente.query('SELECT id FROM archivo WHERE id=$1', [fila.id]);
  assert.equal(sinContexto.rowCount, 0);
});

test('los CHECK rechazan miniatura parcial, ajena, repetida, excesiva o de un tipo incompatible', async () => {
  const a = await cuenta();
  const b = await cuenta();
  const archivos = await par(a.empresa_id);
  const fila = await registrar(a, archivos);
  for (const cambio of [
    { miniatura_sha256: null },
    { miniatura_tamano_bytes: 30721n },
    { miniatura_tamano_bytes: 0n },
    { miniatura_sha256: 'g'.repeat(64) },
    { miniatura_ruta_storage: archivos.imagen.clave },
    { miniatura_ruta_storage: `${b.empresa_id}/${crearId()}` },
    { mime: 'image/png' },
    { categoria: 'pdf' },
  ])
    await assert.rejects(
      enEmpresa(a, () =>
        app.get(TenantContext).db.archivo.update({ where: { id: fila.id }, data: cambio }),
      ),
    );
  const conservada = await enEmpresa(a, () =>
    app.get(TenantContext).db.archivo.findUniqueOrThrow({ where: { id: fila.id } }),
  );
  assert.equal(conservada.version, 1);
  assert.equal(conservada.miniatura_sha256, archivos.miniatura.sha256);
});

test('la miniatura cuenta para rebasar el último byte del límite', async () => {
  const a = await cuenta();
  const archivos = await par(a.empresa_id);
  await registrar(a, archivos);
  await enEmpresa(a, async () => {
    const db = app.get(TenantContext).db;
    const suscripcion = await db.suscripcion.findFirstOrThrow({
      where: { empresa_id: a.empresa_id },
    });
    await db.suscripcionAjuste.create({
      data: {
        empresa_id: a.empresa_id,
        suscripcion_id: suscripcion.id,
        tipo: 'limite',
        clave: 'archivos_mb',
        valor: 1,
      },
    });
    await db.archivo.create({
      data: {
        empresa_id: a.empresa_id,
        categoria: 'pdf',
        nombre_original: 'relleno-sintetico.pdf',
        mime: 'application/pdf',
        tamano_bytes: 1_000_000n - archivos.imagen.tamano_bytes,
        sha256: '0'.repeat(64),
        ruta_storage: 'pruebas/sin-archivo',
      },
    });
  });
  await assert.rejects(
    enEmpresa(a, () => app.get(LimitesService).ejecutar('archivos_mb', 1n, async () => undefined)),
    (error) => {
      assert.equal(
        /** @type {import('../apps/api/src/common/problem-details.filter.js').ProblemException} */ (
          error
        ).getStatus(),
        403,
      );
      return true;
    },
  );
});

test('simula primero y solo retira objetos antiguos sin referencias confirmadas de dos empresas', async () => {
  const a = await cuenta();
  const b = await cuenta();
  const activos = await par(a.empresa_id);
  await registrar(a, activos);
  const retirados = await par(b.empresa_id);
  const fila = await registrar(b, retirados);
  await enEmpresa(b, () =>
    app
      .get(TenantContext)
      .db.archivo.update({ where: { id: fila.id }, data: { eliminado_en: new Date() } }),
  );
  const huerfano = await storage.guardar(a.empresa_id, Buffer.from('operación revertida'));
  const reciente = await storage.guardar(b.empresa_id, Buffer.from('carga en proceso'));
  await envejecer([
    activos.imagen.clave,
    activos.miniatura.clave,
    retirados.imagen.clave,
    retirados.miniatura.clave,
    huerfano.clave,
  ]);
  assert.deepEqual(await mantenimiento().ejecutar(), {
    examinados: 5,
    conservados: 2,
    candidatos: 3,
    eliminados: 0,
  });
  assert.deepEqual(await mantenimiento().ejecutar(true), {
    examinados: 5,
    conservados: 2,
    candidatos: 3,
    eliminados: 3,
  });
  await storage.leer(a.empresa_id, activos.imagen.clave);
  await storage.leer(a.empresa_id, activos.miniatura.clave);
  await storage.leer(b.empresa_id, reciente.clave);
  await assert.rejects(storage.leer(a.empresa_id, huerfano.clave));
  assert.deepEqual(await mantenimiento().ejecutar(true), {
    examinados: 2,
    conservados: 2,
    candidatos: 0,
    eliminados: 0,
  });
});

test('una fila retirada con referencia empresarial conserva ambos objetos como medida conservadora', async () => {
  const a = await cuenta();
  const archivos = await par(a.empresa_id);
  const fila = await registrar(a, archivos);
  await enEmpresa(a, async () => {
    const db = app.get(TenantContext).db;
    await db.producto.create({
      data: {
        empresa_id: a.empresa_id,
        nombre: 'Producto sintético',
        tipo: 'producto',
        unidad_id: (await db.unidadMedida.findFirstOrThrow()).id,
        impuesto_id: (await db.impuesto.findFirstOrThrow({ where: { empresa_id: null } })).id,
        precio_venta: '1',
        precio_incluye_iva: false,
        controla_inventario: false,
        imagen_archivo_id: fila.id,
      },
    });
    await db.archivo.update({ where: { id: fila.id }, data: { eliminado_en: new Date() } });
  });
  await envejecer([archivos.imagen.clave, archivos.miniatura.clave]);
  assert.deepEqual(await mantenimiento().ejecutar(true), {
    examinados: 2,
    conservados: 2,
    candidatos: 0,
    eliminados: 0,
  });
});

test('el archivo original se conserva mientras lo referencia una importación, incluso retirada', async () => {
  const a = await cuenta();
  const archivos = await par(a.empresa_id);
  const fila = await registrar(a, archivos);
  await enEmpresa(a, async () => {
    const db = app.get(TenantContext).db;
    await db.importacion.create({
      data: {
        empresa_id: a.empresa_id,
        tipo: 'clientes',
        archivo_id: fila.id,
        creada_por: a.membresia_id,
        eliminado_en: new Date(),
      },
    });
    await db.archivo.update({ where: { id: fila.id }, data: { eliminado_en: new Date() } });
  });
  await envejecer([archivos.imagen.clave, archivos.miniatura.clave]);
  assert.deepEqual(await mantenimiento().ejecutar(true), {
    examinados: 2,
    conservados: 2,
    candidatos: 0,
    eliminados: 0,
  });
  await storage.leer(a.empresa_id, archivos.imagen.clave);
});

test('si PostgreSQL no confirma las referencias, no se elimina ningún candidato', async () => {
  const a = await cuenta();
  const objeto = await storage.guardar(a.empresa_id, Buffer.from('dato'));
  await envejecer([objeto.clave]);
  const proveedor = {
    cliente: {
      $transaction: async () => {
        throw new Error('fallo sintético de conexión');
      },
    },
  };
  const limpieza = new LimpiezaArchivosService(
    /** @type {InstanceType<typeof PrismaService>} */ (/** @type {unknown} */ (proveedor)),
    storage,
  );
  await assert.rejects(limpieza.ejecutar(true));
  assert.deepEqual(await storage.leer(a.empresa_id, objeto.clave), Buffer.from('dato'));
});

for (const entidad of /** @type {const} */ (['pago', 'cotizacion']))
  test('un archivo retirado ligado a ' + entidad + ' conserva sus bytes históricos', async () => {
    const a = await cuenta(),
      contenido = Buffer.from('%PDF-1.4\nComprobante sintético\n%%EOF'),
      objeto = await storage.guardar(a.empresa_id, contenido);
    await enEmpresa(a, async () => {
      const db = app.get(TenantContext).db,
        c = await db.cliente.create({
          data: {
            empresa_id: a.empresa_id,
            tipo: 'persona',
            nombre: 'Cliente sintético de conservación',
            saldo_cache: entidad === 'pago' ? '-1.00' : '0.00',
          },
        });
      const f = await db.archivo.create({
        data: {
          empresa_id: a.empresa_id,
          categoria: entidad === 'pago' ? 'comprobante' : 'pdf',
          nombre_original: 'comprobante.pdf',
          mime: 'application/pdf',
          tamano_bytes: objeto.tamano_bytes,
          sha256: objeto.sha256,
          ruta_storage: objeto.clave,
          subido_por: a.membresia_id,
          creado_por: a.membresia_id,
        },
      });
      if (entidad === 'pago')
        await db.pago.create({
          data: {
            empresa_id: a.empresa_id,
            cliente_id: c.id,
            folio_recibo: 'REC-000001',
            metodo_clave: 'efectivo',
            fecha_pago: new Date('2026-10-25T00:00:00Z'),
            monto: '1.00',
            clave_idempotencia: crearId(),
            solicitud_hash: 'a'.repeat(64),
            comprobante_archivo_id: f.id,
            creado_por: a.membresia_id,
          },
        });
      else
        await db.cotizacion.create({
          data: {
            empresa_id: a.empresa_id,
            cliente_id: c.id,
            folio: 'COT-000001',
            fecha_emision: new Date('2026-10-25T00:00:00Z'),
            pdf_archivo_id: f.id,
            creado_por: a.membresia_id,
          },
        });
      await db.archivo.update({ where: { id: f.id }, data: { eliminado_en: new Date() } });
    });
    await envejecer([objeto.clave]);
    assert.deepEqual(await mantenimiento().ejecutar(true), {
      examinados: 1,
      conservados: 1,
      candidatos: 0,
      eliminados: 0,
    });
    assert.deepEqual(await storage.leer(a.empresa_id, objeto.clave), contenido);
  });
