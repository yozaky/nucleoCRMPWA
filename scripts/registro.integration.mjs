import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import valores from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };
import { cargarEntornoLocal, RAIZ_REPOSITORIO, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
const { Test } = requireApi('@nestjs/testing');
const { ConfigService } = requireApi('@nestjs/config');
const empresas = new Set();
const usuarios = new Set();
/** @type {import('../apps/api/src/auth/mailer.js').CorreoSalida[]} */
const correos = [];
let fallaCorreo = false;
let origen = '';
let conexion = '';
/** @type {pg.Client} */
let cliente;
/** @type {Awaited<ReturnType<typeof import('../apps/api/src/bootstrap.js').crearApi>>} */
let app;
const modoAnterior = process.env['NODE_ENV'];

before(async () => {
  process.env['NODE_ENV'] = 'test';
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  conexion = url.href;
  cliente = new pg.Client({ connectionString: conexion, connectionTimeoutMillis: 5000 });
  await cliente.connect();
});

beforeEach(async () => {
  correos.length = 0;
  fallaCorreo = false;
  /** @type {typeof import('../apps/api/src/app.module.js')} */
  const moduloApp = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/app.module.js')).href
  );
  /** @type {typeof import('../apps/api/src/config/entorno.js')} */
  const config = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/config/entorno.js')).href
  );
  /** @type {typeof import('../apps/api/src/common/prisma.js')} */
  const prisma = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/prisma.js')).href
  );
  /** @type {typeof import('../apps/api/src/auth/mailer.js')} */
  const mail = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/mailer.js')).href
  );
  /** @type {typeof import('../apps/api/src/common/configurar-http.js')} */
  const http = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/configurar-http.js')).href
  );
  const configuracion = new ConfigService(
    config.validarEntorno({ NODE_ENV: 'test', DATABASE_URL: conexion, LOG_LEVEL: 'silent' }),
  );
  const proveedor = new prisma.PrismaService(configuracion);
  // La extensión solo registra identificadores generados para revisar y eliminar estas pruebas.
  const observado = proveedor.cliente.$extends({
    query: {
      empresa: {
        async create({ args, query }) {
          const fila = await query(args);
          empresas.add(fila.id);
          return fila;
        },
      },
      usuario: {
        async create({ args, query }) {
          const fila = await query(args);
          usuarios.add(fila.id);
          return fila;
        },
      },
    },
  });
  const modulo = await Test.createTestingModule({ imports: [moduloApp.AppModule] })
    .overrideProvider(ConfigService)
    .useValue(configuracion)
    .overrideProvider(prisma.PrismaService)
    .useValue({ cliente: observado, onModuleDestroy: () => proveedor.onModuleDestroy() })
    .overrideProvider(mail.Mailer)
    .useValue({
      /** @param {import('../apps/api/src/auth/mailer.js').CorreoSalida} correo */
      async enviar(correo) {
        if (fallaCorreo) throw new Error('Falla de correo sintética.');
        correos.push(correo);
        return { id: randomUUID() };
      },
    })
    .compile();
  app = modulo.createNestApplication({ logger: false, bodyParser: false });
  http.configurarHttp(app);
  await app.listen(0, '127.0.0.1');
  const direccion = /** @type {import('node:net').AddressInfo} */ (app.getHttpServer().address());
  origen = `http://127.0.0.1:${direccion.port}/api/v1/auth`;
});

afterEach(async () => {
  await app?.close();
});

after(async () => {
  try {
    await cliente.query('BEGIN');
    for (const empresa of empresas) {
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
      for (const tabla of [
        'consentimiento',
        'uso_empresa',
        'plantilla_mensaje',
        'pipeline_etapa',
        'serie_folio',
        'almacen',
        'suscripcion',
        'membresia',
      ]) {
        // Solo tablas de la lista fija e identificadores de las altas de esta ejecución.
        await cliente.query(`DELETE FROM ${tabla} WHERE empresa_id=$1`, [empresa]);
      }
      await cliente.query('DELETE FROM empresa WHERE id=$1', [empresa]);
    }
    await cliente.query('DELETE FROM auth_token WHERE usuario_id=ANY($1::uuid[])', [[...usuarios]]);
    await cliente.query('DELETE FROM usuario WHERE id=ANY($1::uuid[])', [[...usuarios]]);
    await cliente.query('COMMIT');
  } finally {
    await cliente?.end();
    if (modoAnterior === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = modoAnterior;
  }
});

function entrada() {
  return {
    correo: `registro-${randomUUID()}@ejemplo.invalid`,
    password: 'Frase sintética segura 42',
    nombre: 'Persona sintética',
    nombre_empresa: 'Empresa sintética',
    acepta_terminos: true,
    terminos_version: valores.documentos.version,
    acepta_aviso_privacidad: true,
    aviso_privacidad_version: valores.documentos.version,
  };
}

/** @param {string} ruta @param {unknown} datos */
function post(ruta, datos) {
  return fetch(`${origen}/${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  });
}

/** @param {string} correo */
async function empresaDelCorreo(correo) {
  for (const empresa of empresas) {
    await cliente.query('BEGIN');
    try {
      await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
      const filas = await cliente.query(
        'SELECT e.id,m.id AS membresia_id,u.id AS usuario_id FROM empresa e JOIN membresia m ON m.empresa_id=e.id JOIN usuario u ON u.id=m.usuario_id WHERE u.correo=$1',
        [correo],
      );
      if (filas.rows[0]) return filas.rows[0];
    } finally {
      await cliente.query('ROLLBACK');
    }
  }
  return undefined;
}

function tokenDelCorreo() {
  assert.equal(correos.length, 1);
  const enlace = correos[0]?.texto.split('\n').find((linea) => linea.startsWith('http'));
  assert.ok(enlace);
  const url = new URL(enlace);
  assert.equal(url.search, '');
  const token = new URLSearchParams(url.hash.slice(1)).get('token');
  assert.ok(token);
  return token;
}

test('los documentos públicos entregan las versiones sembradas, todos marcados como borradores', async () => {
  const respuesta = await fetch(`${origen}/documentos`);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const docs = await respuesta.json();
  assert.equal(docs.borrador, true);
  assert.equal(docs.terminos.version, valores.documentos.version);
  for (const texto of [
    docs.terminos.contenido,
    docs.encargo.contenido,
    docs.aviso_privacidad.integral,
    docs.aviso_privacidad.simplificado,
  ])
    assert.ok(texto.startsWith('BORRADOR: requiere revisión de un abogado'));
});

test('el registro HTTP crea todos los datos iniciales, conserva aceptaciones y no entrega secretos', async () => {
  const datos = entrada();
  const respuesta = await post('registro', datos);
  assert.equal(respuesta.status, 202);
  assert.deepEqual(Object.keys(await respuesta.json()), ['mensaje']);
  assert.equal(respuesta.headers.get('set-cookie'), null);
  const token = tokenDelCorreo();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const fila = await empresaDelCorreo(datos.correo);
  assert.ok(fila);
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [fila.id]);
    const empresa = await cliente.query(
      'SELECT terminos_version,terminos_aceptados_en FROM empresa WHERE id=$1',
      [fila.id],
    );
    assert.equal(empresa.rows[0].terminos_version, valores.documentos.version);
    assert.ok(empresa.rows[0].terminos_aceptados_en);
    const membresia = await cliente.query(
      'SELECT r.clave,m.estado,m.creado_por FROM membresia m JOIN rol r ON r.id=m.rol_id',
    );
    assert.deepEqual(membresia.rows, [
      { clave: 'dueno', estado: 'activa', creado_por: fila.membresia_id },
    ]);
    const suscripcion = await cliente.query(
      'SELECT p.clave,s.estado FROM suscripcion s JOIN plan p ON p.id=s.plan_id',
    );
    assert.deepEqual(suscripcion.rows, [{ clave: 'gratis', estado: 'activa' }]);
    const almacen = await cliente.query('SELECT nombre,es_principal,activo FROM almacen');
    assert.deepEqual(almacen.rows, [valores.almacen]);
    assert.equal(
      (await cliente.query('SELECT id FROM serie_folio WHERE ultimo_numero=0')).rowCount,
      4,
    );
    assert.equal(
      (await cliente.query('SELECT id FROM pipeline_etapa')).rowCount,
      valores.etapas.length,
    );
    assert.equal(
      (await cliente.query('SELECT id FROM plantilla_mensaje')).rowCount,
      valores.plantillas.length,
    );
    const consentimiento = await cliente.query(
      'SELECT usuario_id,finalidad,otorgado,medio FROM consentimiento',
    );
    assert.deepEqual(consentimiento.rows, [
      { usuario_id: fila.usuario_id, finalidad: 'principal', otorgado: true, medio: 'app' },
    ]);
    const uso = await cliente.query('SELECT limite_clave,valor::text AS valor FROM uso_empresa');
    assert.deepEqual(Object.fromEntries(uso.rows.map((f) => [f.limite_clave, f.valor])), {
      usuarios: '1.00',
      clientes: '0.00',
      productos: '0.00',
      archivos_mb: '0.00',
    });
    const usuario = await cliente.query(
      'SELECT password_hash,correo_verificado_en FROM usuario WHERE id=$1',
      [fila.usuario_id],
    );
    assert.ok(usuario.rows[0].password_hash.startsWith('$argon2id$'));
    assert.equal(usuario.rows[0].correo_verificado_en, null);
    const auth = await cliente.query(
      'SELECT token_hash,expira_en>creado_en AS vigente FROM auth_token WHERE usuario_id=$1',
      [fila.usuario_id],
    );
    assert.equal(auth.rows[0].token_hash, createHash('sha256').update(token).digest('hex'));
    assert.equal(auth.rows[0].vigente, true);
    assert.equal(
      (await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1', [fila.usuario_id]))
        .rowCount,
      0,
    );
  } finally {
    await cliente.query('ROLLBACK');
  }
});

test('el mismo correo concurrente crea una sola empresa sin revelar si ya existía', async () => {
  const datos = entrada();
  const respuestas = await Promise.all([
    post('registro', datos),
    post('registro', { ...datos, correo: datos.correo.toUpperCase() }),
  ]);
  assert.deepEqual(
    respuestas.map((r) => r.status),
    [202, 202],
  );
  assert.deepEqual(await respuestas[0]?.json(), await respuestas[1]?.json());
  assert.equal(correos.length, 1);
  const usuarios = await cliente.query('SELECT id FROM usuario WHERE correo=$1', [datos.correo]);
  assert.equal(usuarios.rowCount, 1);
  assert.ok(await empresaDelCorreo(datos.correo));
});

test('una falla del correo revierte también empresa, membresía, token y valores iniciales', async () => {
  fallaCorreo = true;
  const datos = entrada();
  const respuesta = await post('registro', datos);
  assert.equal(respuesta.status, 500);
  assert.equal(
    (await cliente.query('SELECT id FROM usuario WHERE correo=$1', [datos.correo])).rowCount,
    0,
  );
  assert.equal(await empresaDelCorreo(datos.correo), undefined);
  assert.equal(correos.length, 0);
});

test('no acepta versiones antiguas, campos de empresa inyectados ni ausencia de aceptación', async () => {
  const datos = entrada();
  assert.equal(
    (await post('registro', { ...datos, terminos_version: 'version-antigua' })).status,
    409,
  );
  assert.equal(
    (await post('registro', { ...datos, empresa_id: '0199ab00-0000-7000-8000-000000000001' }))
      .status,
    400,
  );
  assert.equal((await post('registro', { ...datos, acepta_aviso_privacidad: false })).status, 400);
  assert.equal((await post('registro', { ...datos, password: 'password123' })).status, 400);
  assert.equal(
    (await cliente.query('SELECT id FROM usuario WHERE correo=$1', [datos.correo])).rowCount,
    0,
  );
});

test('la verificación solo se consume una vez aun con peticiones simultáneas', async () => {
  const datos = entrada();
  assert.equal((await post('registro', datos)).status, 202);
  const token = tokenDelCorreo();
  const respuestas = await Promise.all([
    post('verificar-correo', { token }),
    post('verificar-correo', { token }),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 400]);
  const usuario = await cliente.query('SELECT correo_verificado_en FROM usuario WHERE correo=$1', [
    datos.correo,
  ]);
  assert.ok(usuario.rows[0].correo_verificado_en);
  assert.equal((await post('verificar-correo', { token })).status, 400);
});

test('un enlace vencido o de recuperación no verifica el correo', async () => {
  const datos = entrada();
  await post('registro', datos);
  const token = tokenDelCorreo();
  const hash = createHash('sha256').update(token).digest('hex');
  await cliente.query(
    "UPDATE auth_token SET creado_en=now()-interval '2 hours',expira_en=now()-interval '1 hour' WHERE token_hash=$1",
    [hash],
  );
  assert.equal((await post('verificar-correo', { token })).status, 400);
  await cliente.query(
    "UPDATE auth_token SET tipo='restablecer_password',expira_en=now()+interval '1 hour' WHERE token_hash=$1",
    [hash],
  );
  assert.equal((await post('verificar-correo', { token })).status, 400);
  const usuario = await cliente.query('SELECT correo_verificado_en FROM usuario WHERE correo=$1', [
    datos.correo,
  ]);
  assert.equal(usuario.rows[0].correo_verificado_en, null);
});

test('el límite estricto de registro responde 429 antes de crear la sexta cuenta', async () => {
  for (let numero = 0; numero < 5; numero++) assert.equal((await post('registro', {})).status, 400);
  const respuesta = await post('registro', entrada());
  assert.equal(respuesta.status, 429);
  assert.ok(respuesta.headers.get('retry-after'));
  assert.equal(correos.length, 0);
});

test('el registro de borradores se rechaza en producción sin modificar datos', async () => {
  const configuracion = app.get(ConfigService);
  configuracion.set('NODE_ENV', 'production');
  const datos = entrada();
  try {
    assert.equal((await post('registro', datos)).status, 500);
    assert.equal(
      (await cliente.query('SELECT id FROM usuario WHERE correo=$1', [datos.correo])).rowCount,
      0,
    );
  } finally {
    configuracion.set('NODE_ENV', 'test');
  }
});
