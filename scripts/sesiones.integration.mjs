import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { app, cliente, cuentaVerificada, empresaDelCorreo, post } from './auth-fixture.mjs';

const nativa = { 'X-Client': 'native' };
const origenWeb = 'http://localhost:8100';

async function iniciar() {
  const datos = await cuentaVerificada();
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { datos, tokens, cuenta };
}

/** @param {string} token */
function renovar(token) {
  return post('refresh', { refresh_token: token }, nativa);
}

test('refresh rota ambos tokens, conserva la familia y su vencimiento y solo almacena hashes', async () => {
  const { tokens, cuenta } = await iniciar();
  const anterior = await cliente.query(
    'SELECT id,familia_id,expira_en FROM sesion WHERE usuario_id=$1',
    [cuenta.usuario_id],
  );
  const respuesta = await renovar(tokens.refresh_token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('set-cookie'), null);
  const nuevos = await respuesta.json();
  assert.notEqual(nuevos.refresh_token, tokens.refresh_token);
  assert.notEqual(nuevos.access_token, tokens.access_token);
  const filas = await cliente.query(
    'SELECT id,familia_id,expira_en,usada_en,revocada_en,refresh_hash FROM sesion WHERE usuario_id=$1 ORDER BY creado_en',
    [cuenta.usuario_id],
  );
  assert.equal(filas.rowCount, 2);
  assert.ok(filas.rows[0].usada_en && filas.rows[0].revocada_en);
  assert.equal(filas.rows[1].usada_en, null);
  assert.equal(filas.rows[1].revocada_en, null);
  assert.equal(filas.rows[1].familia_id, anterior.rows[0].familia_id);
  assert.deepEqual(filas.rows[1].expira_en, anterior.rows[0].expira_en);
  assert.equal(
    filas.rows[1].refresh_hash,
    createHash('sha256').update(nuevos.refresh_token).digest('hex'),
  );
});

test('reutilizar un refresh anterior confirma la revocación familiar antes de responder 401', async () => {
  const { tokens, cuenta } = await iniciar();
  const nuevo = await (await renovar(tokens.refresh_token)).json();
  assert.equal((await renovar(tokens.refresh_token)).status, 401);
  const filas = await cliente.query('SELECT revocada_en FROM sesion WHERE usuario_id=$1', [
    cuenta.usuario_id,
  ]);
  assert.ok(filas.rows.every((fila) => fila.revocada_en));
  assert.equal((await renovar(nuevo.refresh_token)).status, 401);
});

test('dos refresh simultáneos no dejan una sesión utilizable tras detectar reutilización', async () => {
  const { tokens, cuenta } = await iniciar();
  const respuestas = await Promise.all([
    renovar(tokens.refresh_token),
    renovar(tokens.refresh_token),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 401]);
  const exitosa = respuestas.find((r) => r.status === 200);
  assert.ok(exitosa);
  const nueva = await exitosa.json();
  assert.equal((await renovar(nueva.refresh_token)).status, 401);
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
});

test('cerrar una sesión revoca su familia y permite renovar otra del mismo usuario', async () => {
  const { datos, tokens } = await iniciar();
  const otra = await (
    await post('login', { correo: datos.correo, password: datos.password }, nativa)
  ).json();
  assert.equal((await post('logout', { refresh_token: tokens.refresh_token }, nativa)).status, 200);
  assert.equal((await post('logout', { refresh_token: tokens.refresh_token }, nativa)).status, 200);
  assert.equal((await renovar(tokens.refresh_token)).status, 401);
  assert.equal((await renovar(otra.refresh_token)).status, 200);
});

test('cerrar todos los dispositivos revoca las familias del usuario sin afectar otra cuenta', async () => {
  const a = await iniciar();
  const otraA = await (
    await post('login', { correo: a.datos.correo, password: a.datos.password }, nativa)
  ).json();
  const b = await iniciar();
  assert.equal(
    (await post('logout-todos', { refresh_token: a.tokens.refresh_token }, nativa)).status,
    200,
  );
  assert.equal((await renovar(a.tokens.refresh_token)).status, 401);
  assert.equal((await renovar(otraA.refresh_token)).status, 401);
  assert.equal((await renovar(b.tokens.refresh_token)).status, 200);
});

test('un refresh ya rotado no autoriza cerrar otras familias', async () => {
  const { datos, tokens } = await iniciar();
  const rotado = await (await renovar(tokens.refresh_token)).json();
  const otro = await (
    await post('login', { correo: datos.correo, password: datos.password }, nativa)
  ).json();
  assert.equal(
    (await post('logout-todos', { refresh_token: tokens.refresh_token }, nativa)).status,
    401,
  );
  assert.equal((await renovar(otro.refresh_token)).status, 200);
  assert.equal((await renovar(rotado.refresh_token)).status, 401);
});

test('la PWA renueva con cookie y origen verificado y el cierre borra esa misma cookie', async () => {
  const datos = await cuentaVerificada();
  const login = await post('login', { correo: datos.correo, password: datos.password });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const respuesta = await post('refresh', {}, { Origin: origenWeb, Cookie: cookie });
  assert.equal(respuesta.status, 200);
  const nuevo = respuesta.headers.get('set-cookie')?.split(';')[0];
  assert.ok(nuevo && nuevo !== cookie);
  const cuerpo = await respuesta.json();
  assert.equal(cuerpo.refresh_token, undefined);
  const cierre = await post('logout', {}, { Origin: origenWeb, Cookie: nuevo });
  assert.equal(cierre.status, 200);
  assert.match(cierre.headers.get('set-cookie') ?? '', /^nucleo_refresh=;/);
  assert.match(cierre.headers.get('set-cookie') ?? '', /Path=\/api\/v1\/auth/);
  assert.equal((await post('refresh', {}, { Origin: origenWeb, Cookie: nuevo })).status, 401);
});

test('un origen ajeno o ausente no rota ni borra la cookie y native no toma el token de ella', async () => {
  const datos = await cuentaVerificada();
  const login = await post('login', { correo: datos.correo, password: datos.password });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  for (const cabeceras of [
    { Cookie: cookie },
    { Cookie: cookie, Origin: 'https://ajeno.example.invalid' },
  ]) {
    const rechazo = await post('refresh', {}, cabeceras);
    assert.equal(rechazo.status, 403);
    assert.equal(rechazo.headers.get('set-cookie'), null);
  }
  const rechazoNativo = await post('refresh', {}, { ...nativa, Cookie: cookie });
  assert.equal(rechazoNativo.status, 401);
  assert.equal(rechazoNativo.headers.get('set-cookie'), null);
  assert.equal(
    (
      await post(
        'refresh',
        { refresh_token: cookie.split('=')[1] },
        { Origin: origenWeb, Cookie: cookie },
      )
    ).status,
    400,
  );
  assert.equal((await post('refresh', {}, { Origin: origenWeb, Cookie: cookie })).status, 200);
});

test('las cookies duplicadas se rechazan y un refresh desconocido elimina la cookie web', async () => {
  const datos = await cuentaVerificada();
  const login = await post('login', { correo: datos.correo, password: datos.password });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const duplicada = await post(
    'refresh',
    {},
    { Origin: origenWeb, Cookie: `${cookie}; ${cookie}` },
  );
  assert.equal(duplicada.status, 401);
  assert.match(duplicada.headers.get('set-cookie') ?? '', /^nucleo_refresh=;/);
  const desconocida = await post(
    'refresh',
    {},
    { Origin: origenWeb, Cookie: `nucleo_refresh=${'x'.repeat(43)}` },
  );
  assert.equal(desconocida.status, 401);
  assert.match(desconocida.headers.get('set-cookie') ?? '', /HttpOnly/);
});

test('una sesión vencida no obtiene tokens nuevos', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query(
    "UPDATE sesion SET creado_en=now()-interval '31 days',expira_en=now()-interval '1 day' WHERE usuario_id=$1",
    [cuenta.usuario_id],
  );
  assert.equal((await renovar(tokens.refresh_token)).status, 401);
  assert.equal(
    (await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1', [cuenta.usuario_id]))
      .rowCount,
    1,
  );
});

test('suspender la membresía impide renovar y deja revocada la familia', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [cuenta.id]);
    await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
      cuenta.membresia_id,
    ]);
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
  assert.equal((await renovar(tokens.refresh_token)).status, 401);
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
});

test('un bloqueo temporal de login no cierra una sesión verificada que ya estaba abierta', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query(
    "UPDATE usuario SET intentos_fallidos=5,bloqueado_hasta=now()+interval '15 minutes' WHERE id=$1",
    [cuenta.usuario_id],
  );
  assert.equal((await renovar(tokens.refresh_token)).status, 200);
});

test('si falla la firma del access token se revierte la rotación y el refresh original sigue disponible', async () => {
  const { tokens, cuenta } = await iniciar();
  /** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
  const seguridad = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
  );
  const servicio = app.get(seguridad.AccessTokenService);
  const crear = servicio.crear;
  servicio.crear = async () => {
    throw new Error('Falla sintética de firma.');
  };
  try {
    assert.equal((await renovar(tokens.refresh_token)).status, 500);
    const filas = await cliente.query(
      'SELECT usada_en,revocada_en FROM sesion WHERE usuario_id=$1',
      [cuenta.usuario_id],
    );
    assert.deepEqual(filas.rows, [{ usada_en: null, revocada_en: null }]);
  } finally {
    servicio.crear = crear;
  }
  assert.equal((await renovar(tokens.refresh_token)).status, 200);
});

test('cerrar mientras se renueva no deja ninguna sesión activa de la familia', async () => {
  const { tokens, cuenta } = await iniciar();
  const [refresh, cierre] = await Promise.all([
    renovar(tokens.refresh_token),
    post('logout', { refresh_token: tokens.refresh_token }, nativa),
  ]);
  assert.equal(cierre.status, 200);
  assert.ok([200, 401].includes(refresh.status));
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
  if (refresh.status === 200)
    assert.equal((await renovar((await refresh.json()).refresh_token)).status, 401);
});

test('un bloqueo administrativo del usuario impide renovar y confirma la revocación', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query("UPDATE usuario SET estado='bloqueado' WHERE id=$1", [cuenta.usuario_id]);
  assert.equal((await renovar(tokens.refresh_token)).status, 401);
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
});

test('el refresh recalcula el rol vigente y no conserva privilegios anteriores en el nuevo JWT', async () => {
  const { tokens, cuenta } = await iniciar();
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [cuenta.id]);
    const rol = await cliente.query(
      "SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'",
    );
    await cliente.query('UPDATE membresia SET rol_id=$1 WHERE id=$2', [
      rol.rows[0].id,
      cuenta.membresia_id,
    ]);
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
  const respuesta = await renovar(tokens.refresh_token);
  assert.equal(respuesta.status, 200);
  /** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
  const seguridad = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
  );
  const acceso = await app
    .get(seguridad.AccessTokenService)
    .verificar((await respuesta.json()).access_token);
  assert.equal(acceso.identidad.rol, 'vendedor');
});
