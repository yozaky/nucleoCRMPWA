import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { cargarEntornoLocal, RAIZ_REPOSITORIO, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Controller, Get, Post, Inject } = requireApi('@nestjs/common');
const { Test } = requireApi('@nestjs/testing');
const { ConfigService } = requireApi('@nestjs/config');
const { createZodDto, ZodResponse } = requireApi('nestjs-zod');
const { z } = requireApi('zod');

/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
let moduloTenant;
/** @type {Awaited<ReturnType<typeof import('../apps/api/src/bootstrap.js').crearApi>>} */
let app;
/** @type {pg.Client} */
let cliente;
/** @type {import('../apps/api/src/common/tenant-context.js').IdentidadSesion[]} */
const sesiones = [];
/** @type {{id:string, token:string}[]} */
const accesos = [];
let origen = '';
let conexionLimpieza = '';
const modoPrevio = process.env['NODE_ENV'];

// Controlador y datos sintéticos; la firma JWT y la validación de sesiones son reales.
class ControladorPrueba {
  /** @param {import('../apps/api/src/common/tenant-context.js').TenantContext} tenant */
  constructor(tenant) {
    this.tenant = tenant;
  }

  async archivos() {
    await new Promise((resolver) => setTimeout(resolver, 20));
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      ids: (await this.tenant.db.archivo.findMany({ select: { id: true } })).map((f) => f.id),
    };
  }

  async crear() {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.archivo.create({
      data: {
        empresa_id,
        categoria: 'pdf',
        nombre_original: 'prueba.pdf',
        mime: 'application/pdf',
        tamano_bytes: 12n,
        sha256: '0'.repeat(64),
        ruta_storage: 'pruebas/tenant',
        creado_por: membresia_id,
      },
      select: { id: true, empresa_id: true },
    });
  }

  async fallar() {
    await this.crear();
    throw new Error('Fallo sintético posterior a escribir.');
  }
  async salidaInvalida() {
    await this.crear();
    return { estado: 'incorrecto' };
  }

  async anidar() {
    const antes = await this.tenant.db.$queryRaw`SELECT txid_current()::text AS id`;
    const despues = await this.tenant.ejecutar(
      this.tenant.sesion,
      async () => this.tenant.db.$queryRaw`SELECT txid_current()::text AS id`,
    );
    return { antes, despues };
  }
}

/** @param {string} nombre @param {MethodDecorator} decorador */
function decorar(nombre, decorador) {
  const descriptor = Object.getOwnPropertyDescriptor(ControladorPrueba.prototype, nombre);
  assert.ok(descriptor);
  decorador(ControladorPrueba.prototype, nombre, descriptor);
}

before(async () => {
  process.env['NODE_ENV'] = 'test';
  const valores = await cargarEntornoLocal();
  const url = validarUrlLocal(valores.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const migrador = validarUrlLocal(valores.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  migrador.pathname = '/nucleo_test';
  conexionLimpieza = migrador.href;
  cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await cliente.connect();
  await cliente.query('BEGIN');
  const usuario =
    await cliente.query(`INSERT INTO usuario (correo,password_hash,nombre,correo_verificado_en)
    VALUES (uuidv7()::text || '@ejemplo.invalid','hash-sintetico','Persona de prueba',clock_timestamp()) RETURNING id::text`);
  for (let indice = 0; indice < 2; indice += 1) {
    const { rows } = await cliente.query('SELECT uuidv7()::text AS id');
    const empresa = rows[0].id;
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await cliente.query(
      "INSERT INTO empresa (id,slug,nombre_comercial) VALUES ($1,$2,'Negocio de prueba HTTP')",
      [empresa, `tenant-${empresa}`],
    );
    const membresia = await cliente.query(
      `INSERT INTO membresia (empresa_id,usuario_id,rol_id)
      VALUES ($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno')) RETURNING id::text`,
      [empresa, usuario.rows[0].id],
    );
    sesiones.push({
      empresa_id: empresa,
      usuario_id: usuario.rows[0].id,
      membresia_id: membresia.rows[0].id,
      rol: 'dueno',
    });
    const acceso = await cliente.query(
      `INSERT INTO sesion (usuario_id,empresa_id,refresh_hash,familia_id,expira_en)
      VALUES ($1,$2,replace(uuidv7()::text,'-','') || replace(uuidv7()::text,'-',''),uuidv7(),clock_timestamp()+interval '30 days') RETURNING id::text`,
      [usuario.rows[0].id, empresa],
    );
    accesos.push({ id: acceso.rows[0].id, token: '' });
    await cliente.query(
      `INSERT INTO archivo (empresa_id,categoria,nombre_original,mime,tamano_bytes,sha256,ruta_storage)
      VALUES ($1,'pdf','inicial.pdf','application/pdf',1,$2,'pruebas/inicial')`,
      [empresa, '0'.repeat(64)],
    );
  }
  await cliente.query('COMMIT');

  /** @type {typeof import('../apps/api/src/app.module.js')} */
  const moduloApp = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/app.module.js')).href
  );
  moduloTenant = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js')).href
  );
  /** @type {typeof import('../apps/api/src/config/entorno.js')} */
  const configuracion = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/config/entorno.js')).href
  );
  /** @type {typeof import('../apps/api/src/common/configurar-http.js')} */
  const http = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/configurar-http.js')).href
  );
  Controller('prueba-tenant')(ControladorPrueba);
  Inject(moduloTenant.TenantContext)(ControladorPrueba, undefined, 0);
  decorar('archivos', Get('archivos'));
  decorar('crear', Post('crear'));
  decorar('fallar', Post('fallar'));
  decorar('salidaInvalida', Post('salida-invalida'));
  decorar('anidar', Get('anidar'));
  class SoloOk extends createZodDto(z.object({ estado: z.literal('ok') })) {}
  decorar('salidaInvalida', ZodResponse({ type: SoloOk }));
  const modulo = await Test.createTestingModule({
    imports: [moduloApp.AppModule],
    controllers: [ControladorPrueba],
  })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService(
        configuracion.validarEntorno({
          NODE_ENV: 'test',
          DATABASE_URL: url.href,
          LOG_LEVEL: 'silent',
          JWT_ACCESS_SECRET: 'ab'.repeat(32),
        }),
      ),
    )
    .compile();
  app = modulo.createNestApplication({ logger: false, bodyParser: false });
  /** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
  const seguridad = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
  );
  for (let indice = 0; indice < sesiones.length; indice++) {
    const identidad = sesiones[indice];
    const acceso = accesos[indice];
    assert.ok(identidad && acceso);
    acceso.token = await app.get(seguridad.AccessTokenService).crear(identidad, acceso.id);
  }
  http.configurarHttp(app);
  await app.listen(0, '127.0.0.1');
  const direccion = /** @type {import('node:net').AddressInfo} */ (app.getHttpServer().address());
  origen = `http://127.0.0.1:${direccion.port}/api/v1/prueba-tenant`;
});

after(async () => {
  try {
    await app?.close();
    // Solo el migrador de nucleo_test limpia la configuración sintética automática.
    if (conexionLimpieza) {
      const limpieza = new pg.Client({
        connectionString: conexionLimpieza,
        connectionTimeoutMillis: 5000,
      });
      try {
        await limpieza.connect();
        await limpieza.query('BEGIN');
        for (const sesion of sesiones) {
          await limpieza.query("SELECT set_config('app.empresa_id',$1,true)", [sesion.empresa_id]);
          await limpieza.query('DELETE FROM config_cobranza WHERE empresa_id=$1', [
            sesion.empresa_id,
          ]);
        }
        await limpieza.query('COMMIT');
      } finally {
        await limpieza.end();
      }
    }
    if (cliente) {
      await cliente.query('ROLLBACK');
      await cliente.query('BEGIN');
      for (const sesion of sesiones) {
        await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [sesion.empresa_id]);
        await cliente.query('DELETE FROM sesion WHERE empresa_id=$1', [sesion.empresa_id]);
        await cliente.query('DELETE FROM archivo WHERE empresa_id=$1', [sesion.empresa_id]);
        await cliente.query('DELETE FROM membresia WHERE empresa_id=$1', [sesion.empresa_id]);
        await cliente.query('DELETE FROM empresa WHERE id=$1', [sesion.empresa_id]);
      }
      if (sesiones[0])
        await cliente.query('DELETE FROM usuario WHERE id=$1', [sesiones[0].usuario_id]);
      await cliente.query('COMMIT');
    }
  } finally {
    await cliente?.end();
    if (modoPrevio === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = modoPrevio;
  }
});

/** @param {string} ruta @param {string} token @param {RequestInit} opciones */
async function pedir(ruta, token = 'prueba-a', opciones = {}) {
  const bearer =
    token === 'prueba-a' ? accesos[0]?.token : token === 'prueba-b' ? accesos[1]?.token : token;
  return fetch(`${origen}/${ruta}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...opciones.headers,
    },
  });
}

test('cada petición ve únicamente la empresa de su identidad verificada', async () => {
  const a = await (await pedir('archivos')).json();
  const b = await (await pedir('archivos', 'prueba-b')).json();
  assert.equal(a.empresa_id, sesiones[0]?.empresa_id);
  assert.equal(b.empresa_id, sesiones[1]?.empresa_id);
  assert.equal(a.ids.length, 1);
  assert.equal(b.ids.length, 1);
  assert.notEqual(a.ids[0], b.ids[0]);
});

test('el cuerpo y las cabeceras no sustituyen la empresa de la sesión', async () => {
  const respuesta = await pedir('crear', 'prueba-a', {
    method: 'POST',
    headers: { 'X-Empresa-Id': sesiones[1]?.empresa_id ?? '' },
    body: JSON.stringify({ empresa_id: sesiones[1]?.empresa_id }),
  });
  assert.equal(respuesta.status, 201);
  const datos = await respuesta.json();
  assert.equal(datos.empresa_id, sesiones[0]?.empresa_id);
  const ajenos = await (await pedir('archivos', 'prueba-b')).json();
  assert.equal(ajenos.ids.includes(datos.id), false);
});

test('sin sesión, falsificar empresa por HTTP no permite consultar ni escribir', async () => {
  const respuesta = await pedir('crear', '', {
    method: 'POST',
    headers: { 'X-Empresa-Id': sesiones[0]?.empresa_id ?? '' },
    body: JSON.stringify({ empresa_id: sesiones[0]?.empresa_id }),
  });
  assert.equal(respuesta.status, 401);
  assert.equal((await respuesta.json()).code, 'NO_AUTENTICADO');
});

test('un error del controlador revierte la escritura antes de responder', async () => {
  const antes = await (await pedir('archivos')).json();
  assert.equal((await pedir('fallar', 'prueba-a', { method: 'POST', body: '{}' })).status, 500);
  const despues = await (await pedir('archivos')).json();
  assert.deepEqual(despues, antes);
});

test('una respuesta que falla la serialización también revierte la escritura', async () => {
  const antes = await (await pedir('archivos')).json();
  const respuesta = await pedir('salida-invalida', 'prueba-a', { method: 'POST', body: '{}' });
  assert.equal(respuesta.status, 500);
  assert.equal((await respuesta.json()).code, 'ERROR_INTERNO');
  const despues = await (await pedir('archivos')).json();
  assert.deepEqual(despues, antes);
});

test('las peticiones concurrentes conservan contextos separados', async () => {
  const esperados = await Promise.all(
    ['prueba-a', 'prueba-b'].map(async (token) => (await pedir('archivos', token)).json()),
  );
  const concurrentes = await Promise.all(
    Array.from({ length: 8 }, async (_, indice) => {
      const datos = await (await pedir('archivos', indice % 2 ? 'prueba-b' : 'prueba-a')).json();
      return { indice: indice % 2, datos };
    }),
  );
  for (const { indice, datos } of concurrentes) assert.deepEqual(datos, esperados[indice]);
});

test('las operaciones anidadas comparten la misma transacción de PostgreSQL', async () => {
  const respuesta = await pedir('anidar');
  assert.equal(respuesta.status, 200);
  const datos = await respuesta.json();
  assert.deepEqual(datos.antes, datos.despues);
});

test('el cliente base no conserva la empresa después de devolver conexiones al pool', async () => {
  /** @type {typeof import('../apps/api/src/common/prisma.js')} */
  const moduloPrisma = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/prisma.js')).href
  );
  assert.equal(await app.get(moduloPrisma.PrismaService).cliente.archivo.count(), 0);
  assert.throws(() => app.get(moduloTenant.TenantContext).db);
});
