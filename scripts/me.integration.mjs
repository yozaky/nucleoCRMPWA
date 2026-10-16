import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  cliente,
  correos,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
  tokenDelCorreo,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { authMeRespuestaSchema } from '../packages/shared/dist/index.js';

const nativa = { 'X-Client': 'native' };

async function iniciar() {
  const datos = await cuentaVerificada();
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { datos, tokens, cuenta };
}

/** @param {string} token @param {Record<string,string>} cabeceras */
function me(token = '', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/me`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}

/** @param {string} empresa @param {() => Promise<void>} accion */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    await accion();
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

test('GET /me entrega solo perfil propio, empresa, membresía y permisos de su rol', async () => {
  const { datos, tokens, cuenta } = await iniciar();
  const respuesta = await me(tokens.access_token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const cuerpo = authMeRespuestaSchema.parse(await respuesta.json());
  assert.deepEqual(Object.keys(cuerpo).sort(), ['empresa', 'membresia', 'permisos', 'usuario']);
  assert.deepEqual(cuerpo.usuario, {
    id: cuenta.usuario_id,
    nombre: datos.nombre,
    correo: datos.correo,
    telefono: null,
    idioma: 'es-MX',
  });
  assert.equal(cuerpo.empresa.id, cuenta.id);
  assert.deepEqual(cuerpo.membresia, {
    id: cuenta.membresia_id,
    rol: 'dueno',
    alcance_datos: 'todos',
  });
  assert.ok(
    cuerpo.permisos.some((p) => p.clave === 'usuarios.administrar' && p.alcance === 'todos'),
  );
  for (const secreto of [
    'password_hash',
    'refresh_hash',
    'refresh_token',
    'familia_id',
    'intentos_fallidos',
    'token_hash',
  ])
    assert.equal(JSON.stringify(cuerpo).includes(`"${secreto}"`), false);
});

test('sin bearer o con firma alterada no se consulta el perfil', async () => {
  const { tokens } = await iniciar();
  for (const token of ['', 'invalido', `${tokens.access_token}alterado`]) {
    const respuesta = await me(token);
    assert.equal(respuesta.status, 401);
    assert.equal((await respuesta.json()).code, 'NO_AUTENTICADO');
  }
});

test('la cookie de refresh sola no autentica GET /me', async () => {
  const { tokens } = await iniciar();
  assert.equal((await me('', { Cookie: `nucleo_refresh=${tokens.refresh_token}` })).status, 401);
});

test('cada usuario ve su empresa aun con peticiones concurrentes y cabeceras ajenas', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const respuestas = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      me(i % 2 ? a.tokens.access_token : b.tokens.access_token, {
        'X-Empresa-Id': i % 2 ? b.cuenta.id : a.cuenta.id,
      }),
    ),
  );
  for (let i = 0; i < respuestas.length; i++) {
    const respuesta = respuestas[i];
    assert.ok(respuesta);
    assert.equal(respuesta.status, 200);
    const cuerpo = authMeRespuestaSchema.parse(await respuesta.json());
    assert.equal(cuerpo.empresa.id, i % 2 ? a.cuenta.id : b.cuenta.id);
    assert.equal(cuerpo.usuario.id, i % 2 ? a.cuenta.usuario_id : b.cuenta.usuario_id);
  }
});

test('una sesión revocada por logout deja de consultar el perfil de inmediato', async () => {
  const { tokens } = await iniciar();
  assert.equal((await post('logout', { refresh_token: tokens.refresh_token }, nativa)).status, 200);
  assert.equal((await me(tokens.access_token)).status, 401);
});

test('un access token de la rotación anterior se rechaza y el nuevo sigue vigente', async () => {
  const { tokens } = await iniciar();
  const respuesta = await post('refresh', { refresh_token: tokens.refresh_token }, nativa);
  assert.equal(respuesta.status, 200);
  const nuevo = await respuesta.json();
  assert.equal((await me(tokens.access_token)).status, 401);
  assert.equal((await me(nuevo.access_token)).status, 200);
  assert.equal(
    (await post('refresh', { refresh_token: tokens.refresh_token }, nativa)).status,
    401,
  );
  assert.equal((await me(nuevo.access_token)).status, 401);
});

test('logout-todos invalida los access tokens de todas las familias de la cuenta', async () => {
  const { datos, tokens } = await iniciar();
  const otra = await (
    await post('login', { correo: datos.correo, password: datos.password }, nativa)
  ).json();
  assert.equal(
    (await post('logout-todos', { refresh_token: tokens.refresh_token }, nativa)).status,
    200,
  );
  for (const token of [tokens.access_token, otra.access_token])
    assert.equal((await me(token)).status, 401);
});

test('restablecer contraseña invalida también un access token cuya firma todavía es válida', async () => {
  const { datos, tokens } = await iniciar();
  correos.length = 0;
  assert.equal((await post('olvide-password', { correo: datos.correo })).status, 202);
  const token = tokenDelCorreo();
  assert.equal(
    (await post('restablecer-password', { token, password: 'Nueva frase sintética de prueba 84' }))
      .status,
    200,
  );
  assert.equal((await me(tokens.access_token)).status, 401);
});

test('una sesión vencida se rechaza aunque el JWT todavía no expire', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query(
    "UPDATE sesion SET creado_en=now()-interval '31 days',expira_en=now()-interval '1 day' WHERE usuario_id=$1",
    [cuenta.usuario_id],
  );
  assert.equal((await me(tokens.access_token)).status, 401);
});

for (const cambio of /** @type {const} */ (['suspendida', 'eliminada', 'futura', 'finalizada'])) {
  test(`una membresía ${cambio} impide usar el perfil`, async () => {
    const { tokens, cuenta } = await iniciar();
    const cambios = {
      suspendida: "estado='suspendida'",
      eliminada: 'eliminado_en=clock_timestamp()',
      futura: "desde=now()+interval '1 day'",
      finalizada: "desde=now()-interval '2 days',hasta=now()-interval '1 day'",
    };
    await enEmpresa(cuenta.id, async () => {
      await cliente.query(`UPDATE membresia SET ${cambios[cambio]} WHERE id=$1`, [
        cuenta.membresia_id,
      ]);
    });
    assert.equal((await me(tokens.access_token)).status, 401);
  });
}

test('el bloqueo administrativo o la pérdida de verificación del usuario impiden el acceso', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query("UPDATE usuario SET estado='bloqueado' WHERE id=$1", [cuenta.usuario_id]);
  assert.equal((await me(tokens.access_token)).status, 401);
  await cliente.query("UPDATE usuario SET estado='activo',correo_verificado_en=NULL WHERE id=$1", [
    cuenta.usuario_id,
  ]);
  assert.equal((await me(tokens.access_token)).status, 401);
});

test('una empresa suspendida no permite consultar el perfil con un JWT previo', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [cuenta.id]);
  });
  assert.equal((await me(tokens.access_token)).status, 401);
});

test('un cambio de rol invalida los permisos anteriores hasta renovar el token', async () => {
  const { tokens, cuenta } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    const rol = await cliente.query(
      "SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'",
    );
    await cliente.query('UPDATE membresia SET rol_id=$1,alcance_datos=$2 WHERE id=$3', [
      rol.rows[0].id,
      'propios',
      cuenta.membresia_id,
    ]);
  });
  assert.equal((await me(tokens.access_token)).status, 401);
  const nuevo = await (
    await post('refresh', { refresh_token: tokens.refresh_token }, nativa)
  ).json();
  const respuesta = await me(nuevo.access_token);
  assert.equal(respuesta.status, 200);
  const cuerpo = authMeRespuestaSchema.parse(await respuesta.json());
  assert.equal(cuerpo.membresia.rol, 'vendedor');
  assert.equal(cuerpo.membresia.alcance_datos, 'propios');
  assert.equal(
    cuerpo.permisos.some((p) => p.clave === 'usuarios.administrar'),
    false,
  );
});

test('claims firmados que mezclan otra sesión, usuario o membresía se rechazan', async () => {
  const a = await iniciar();
  const b = await iniciar();
  /** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
  const seguridad = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
  );
  const servicio = app.get(seguridad.AccessTokenService);
  const claimsA = await servicio.verificar(a.tokens.access_token);
  const claimsB = await servicio.verificar(b.tokens.access_token);
  const combinaciones = [
    { identidad: claimsA.identidad, sesion: claimsB.sesion_id },
    { identidad: { ...claimsA.identidad, empresa_id: b.cuenta.id }, sesion: claimsA.sesion_id },
    {
      identidad: { ...claimsA.identidad, membresia_id: b.cuenta.membresia_id },
      sesion: claimsA.sesion_id,
    },
    {
      identidad: { ...claimsA.identidad, usuario_id: b.cuenta.usuario_id },
      sesion: claimsA.sesion_id,
    },
  ];
  for (const caso of combinaciones)
    assert.equal((await me(await servicio.crear(caso.identidad, caso.sesion))).status, 401);
});

test('un perfil autenticado conserva una sola transacción y devuelve el pool sin empresa fijada', async () => {
  const { tokens } = await iniciar();
  /** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
  const tenantModulo = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js')).href
  );
  /** @type {typeof import('../apps/api/src/common/prisma.js')} */
  const prismaModulo = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/prisma.js')).href
  );
  const tenant = app.get(tenantModulo.TenantContext);
  const original = tenant.ejecutar;
  const ejecutar = original.bind(tenant);
  let llamadas = 0;
  tenant.ejecutar = (identidad, trabajo) =>
    ejecutar(identidad, async () => {
      llamadas++;
      const antes = await tenant.db.$queryRaw`SELECT pg_current_xact_id()::text AS id`;
      const resultado = await trabajo();
      const despues = await tenant.db.$queryRaw`SELECT pg_current_xact_id()::text AS id`;
      assert.deepEqual(antes, despues);
      return resultado;
    });
  try {
    assert.equal((await me(tokens.access_token)).status, 200);
  } finally {
    tenant.ejecutar = original;
  }
  assert.equal(llamadas, 1);
  const base = app.get(prismaModulo.PrismaService).cliente;
  const resultado =
    await base.$queryRaw`SELECT NULLIF(current_setting('app.empresa_id',true),'') IS NULL AS limpio`;
  assert.deepEqual(resultado, [{ limpio: true }]);
  assert.throws(() => tenant.db);
});
