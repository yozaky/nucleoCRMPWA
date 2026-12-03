import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import {
  app,
  ConfigService,
  cliente,
  correos,
  cuentaVerificada,
  empresaDelCorreo,
  entrada,
  post,
  provocarFallaCorreo,
  tokenDelCorreo,
} from './auth-fixture.mjs';

const passwordNueva = 'Otra frase sintética de acceso 84';
const nativa = { 'X-Client': 'native' };

/** @param {string} correo */
async function pedirEnlace(correo) {
  correos.length = 0;
  const respuesta = await post('olvide-password', { correo });
  assert.equal(respuesta.status, 202);
  return tokenDelCorreo();
}

/** @param {string} token @param {string} password */
function restablecer(token, password = passwordNueva) {
  return post('restablecer-password', { token, password });
}

test('olvidé contraseña responde igual para un correo conocido y uno desconocido sin revelar tokens', async () => {
  const datos = await cuentaVerificada();
  correos.length = 0;
  const desconocida = await post('olvide-password', {
    correo: `inexistente-${randomUUID()}@ejemplo.invalid`,
  });
  assert.equal(desconocida.status, 202);
  assert.equal(correos.length, 0);
  const conocida = await post('olvide-password', { correo: datos.correo.toUpperCase() });
  assert.equal(conocida.status, 202);
  assert.deepEqual(await conocida.json(), await desconocida.json());
  assert.equal(conocida.headers.get('cache-control'), 'no-store');
  assert.equal(conocida.headers.get('set-cookie'), null);
  assert.deepEqual(
    Object.keys(await (await post('olvide-password', { correo: datos.correo })).json()),
    ['mensaje'],
  );
  const token = tokenDelCorreo();
  const fila = await cliente.query(
    "SELECT token_hash,extract(epoch FROM expira_en-creado_en)::int AS segundos FROM auth_token WHERE tipo='restablecer_password' AND token_hash=$1",
    [createHash('sha256').update(token).digest('hex')],
  );
  assert.equal(fila.rowCount, 1);
  assert.ok(fila.rows[0].segundos >= 2690 && fila.rows[0].segundos <= 2710);
});

test('el restablecimiento cambia la contraseña, limpia bloqueo y revoca todas las sesiones de esa cuenta', async () => {
  const datos = await cuentaVerificada();
  const credenciales = { correo: datos.correo, password: datos.password };
  const uno = await (await post('login', credenciales, nativa)).json();
  const dos = await (await post('login', credenciales, nativa)).json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const otros = await cuentaVerificada();
  const ajena = await (
    await post('login', { correo: otros.correo, password: otros.password }, nativa)
  ).json();
  const token = await pedirEnlace(datos.correo);
  await cliente.query(
    "UPDATE usuario SET intentos_fallidos=5,bloqueado_hasta=now()+interval '15 minutes' WHERE id=$1",
    [cuenta.usuario_id],
  );
  const respuesta = await restablecer(token);
  assert.equal(respuesta.status, 200);
  assert.deepEqual(Object.keys(await respuesta.json()), ['mensaje']);
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
  const usuario = await cliente.query(
    'SELECT intentos_fallidos,bloqueado_hasta FROM usuario WHERE id=$1',
    [cuenta.usuario_id],
  );
  assert.deepEqual(usuario.rows[0], { intentos_fallidos: 0, bloqueado_hasta: null });
  for (const refresh_token of [uno.refresh_token, dos.refresh_token])
    assert.equal((await post('refresh', { refresh_token }, nativa)).status, 401);
  assert.equal((await post('refresh', { refresh_token: ajena.refresh_token }, nativa)).status, 200);
  assert.equal((await post('login', credenciales, nativa)).status, 401);
  assert.equal(
    (await post('login', { correo: datos.correo, password: passwordNueva }, nativa)).status,
    200,
  );
  assert.equal((await restablecer(token)).status, 400);
});

test('pedir un enlace no cambia la contraseña ni cierra sesiones antes de usarlo', async () => {
  const datos = await cuentaVerificada();
  const sesion = await (
    await post('login', { correo: datos.correo, password: datos.password }, nativa)
  ).json();
  await pedirEnlace(datos.correo);
  assert.equal(
    (await post('refresh', { refresh_token: sesion.refresh_token }, nativa)).status,
    200,
  );
  assert.equal(
    (await post('login', { correo: datos.correo, password: datos.password }, nativa)).status,
    200,
  );
});

test('un enlace vencido o de verificación no puede cambiar la contraseña', async () => {
  const datos = entrada();
  await post('registro', datos);
  const verificacion = tokenDelCorreo();
  assert.equal((await restablecer(verificacion)).status, 400);
  const token = await pedirEnlace(datos.correo);
  assert.equal((await post('verificar-correo', { token })).status, 400);
  await cliente.query(
    "UPDATE auth_token SET creado_en=now()-interval '2 hours',expira_en=now()-interval '1 hour' WHERE token_hash=$1",
    [createHash('sha256').update(token).digest('hex')],
  );
  assert.equal((await restablecer(token)).status, 400);
  assert.equal((await post('verificar-correo', { token: verificacion })).status, 200);
  assert.equal(
    (await post('login', { correo: datos.correo, password: datos.password })).status,
    200,
  );
});

test('los pedidos de recuperación concurrentes envían un solo correo durante el intervalo por usuario', async () => {
  const datos = await cuentaVerificada();
  correos.length = 0;
  const respuestas = await Promise.all(
    Array.from({ length: 3 }, () => post('olvide-password', { correo: datos.correo })),
  );
  assert.ok(respuestas.every((r) => r.status === 202));
  assert.equal(correos.length, 1);
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.equal(
    (
      await cliente.query(
        "SELECT id FROM auth_token WHERE usuario_id=$1 AND tipo='restablecer_password'",
        [cuenta.usuario_id],
      )
    ).rowCount,
    1,
  );
});

test('un enlace nuevo revoca al anterior después del intervalo de envío', async () => {
  const datos = await cuentaVerificada();
  const anterior = await pedirEnlace(datos.correo);
  await cliente.query(
    "UPDATE auth_token SET creado_en=now()-interval '2 minutes' WHERE token_hash=$1",
    [createHash('sha256').update(anterior).digest('hex')],
  );
  const nuevo = await pedirEnlace(datos.correo);
  assert.notEqual(anterior, nuevo);
  assert.equal((await restablecer(anterior)).status, 400);
  assert.equal((await restablecer(nuevo)).status, 200);
});

test('si falla el correo de recuperación se revierte la revocación del enlace anterior', async () => {
  const datos = await cuentaVerificada();
  const anterior = await pedirEnlace(datos.correo);
  const hash = createHash('sha256').update(anterior).digest('hex');
  await cliente.query(
    "UPDATE auth_token SET creado_en=now()-interval '2 minutes' WHERE token_hash=$1",
    [hash],
  );
  provocarFallaCorreo();
  assert.equal((await post('olvide-password', { correo: datos.correo })).status, 500);
  const original = await cliente.query('SELECT revocado_en FROM auth_token WHERE token_hash=$1', [
    hash,
  ]);
  assert.equal(original.rows[0].revocado_en, null);
  assert.equal((await restablecer(anterior)).status, 200);
});

test('dos restablecimientos simultáneos consumen el enlace una sola vez', async () => {
  const datos = await cuentaVerificada();
  const token = await pedirEnlace(datos.correo);
  const respuestas = await Promise.all([restablecer(token), restablecer(token)]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 400]);
  assert.equal(
    (await post('login', { correo: datos.correo, password: passwordNueva })).status,
    200,
  );
});

test('el restablecimiento concurrente con login no deja sesiones abiertas con la contraseña anterior', async () => {
  const datos = await cuentaVerificada();
  const token = await pedirEnlace(datos.correo);
  const [login, reset] = await Promise.all([
    post('login', { correo: datos.correo, password: datos.password }, nativa),
    restablecer(token),
  ]);
  assert.equal(reset.status, 200);
  assert.ok([200, 401].includes(login.status));
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
});

test('el restablecimiento concurrente con refresh también revoca la sesión que se esté creando', async () => {
  const datos = await cuentaVerificada();
  const sesion = await (
    await post('login', { correo: datos.correo, password: datos.password }, nativa)
  ).json();
  const token = await pedirEnlace(datos.correo);
  const [refresh, reset] = await Promise.all([
    post('refresh', { refresh_token: sesion.refresh_token }, nativa),
    restablecer(token),
  ]);
  assert.equal(reset.status, 200);
  assert.ok([200, 401].includes(refresh.status));
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.equal(
    (
      await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1 AND revocada_en IS NULL', [
        cuenta.usuario_id,
      ])
    ).rowCount,
    0,
  );
});

test('reenviar verificación reemplaza el enlace anterior y permite recuperar una cuenta no verificada', async () => {
  const datos = entrada();
  await post('registro', datos);
  const anterior = tokenDelCorreo();
  await cliente.query(
    "UPDATE auth_token SET creado_en=now()-interval '2 minutes' WHERE token_hash=$1",
    [createHash('sha256').update(anterior).digest('hex')],
  );
  correos.length = 0;
  assert.equal((await post('reenviar-verificacion', { correo: datos.correo })).status, 202);
  const nuevo = tokenDelCorreo();
  assert.equal((await post('verificar-correo', { token: anterior })).status, 400);
  assert.equal((await post('verificar-correo', { token: nuevo })).status, 200);
});

test('reenviar a una cuenta verificada o desconocida no envía correo ni revela su estado', async () => {
  const datos = await cuentaVerificada();
  correos.length = 0;
  const conocida = await post('reenviar-verificacion', { correo: datos.correo });
  const desconocida = await post('reenviar-verificacion', {
    correo: `inexistente-${randomUUID()}@ejemplo.invalid`,
  });
  assert.equal(conocida.status, 202);
  assert.deepEqual(await conocida.json(), await desconocida.json());
  assert.equal(correos.length, 0);
});

test('verificar y reenviar simultáneamente respetan el mismo orden de bloqueo', async () => {
  const datos = entrada();
  await post('registro', datos);
  const anterior = tokenDelCorreo();
  await cliente.query(
    "UPDATE auth_token SET creado_en=now()-interval '2 minutes' WHERE token_hash=$1",
    [createHash('sha256').update(anterior).digest('hex')],
  );
  correos.length = 0;
  const [verificar, reenviar] = await Promise.all([
    post('verificar-correo', { token: anterior }),
    post('reenviar-verificacion', { correo: datos.correo }),
  ]);
  assert.equal(reenviar.status, 202);
  assert.ok([200, 400].includes(verificar.status));
  if (verificar.status === 400)
    assert.equal((await post('verificar-correo', { token: tokenDelCorreo() })).status, 200);
  assert.equal(
    (await post('login', { correo: datos.correo, password: datos.password })).status,
    200,
  );
});

test('una contraseña común o datos adicionales no consumen el enlace de recuperación', async () => {
  const datos = await cuentaVerificada();
  const token = await pedirEnlace(datos.correo);
  assert.equal((await restablecer(token, 'password123')).status, 400);
  assert.equal(
    (
      await post('restablecer-password', {
        token,
        password: passwordNueva,
        usuario_id: randomUUID(),
      })
    ).status,
    400,
  );
  assert.equal((await restablecer(token)).status, 200);
});

test('el límite por IP se aplica aunque se soliciten correos desconocidos', async () => {
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await post('olvide-password', { correo: `inexistente-${i}@ejemplo.invalid` })).status,
      202,
    );
  assert.equal((await post('olvide-password', { correo: 'otra@ejemplo.invalid' })).status, 429);
  assert.equal(correos.length, 0);
});

test('en producción se solicita y se consume un enlace de recuperación de un solo uso', async () => {
  const datos = await cuentaVerificada();
  const config = app.get(ConfigService);
  const origenPublico = 'https://app.ejemplo.invalid';
  config.set('NODE_ENV', 'production');
  config.set('APP_ORIGIN', origenPublico);
  try {
    correos.length = 0;
    const desconocida = await post('olvide-password', {
      correo: `inexistente-${randomUUID()}@ejemplo.invalid`,
    });
    assert.equal(desconocida.status, 202);
    assert.equal(correos.length, 0);

    const conocida = await post('olvide-password', { correo: datos.correo });
    assert.equal(conocida.status, 202);
    assert.deepEqual(await conocida.json(), await desconocida.json());
    assert.equal(correos.length, 1);
    const urlDelCorreo = correos[0]?.texto.split('\n')[1];
    assert.ok(urlDelCorreo);
    const enlace = new URL(urlDelCorreo);
    assert.equal(enlace.origin, origenPublico);
    assert.equal(enlace.pathname, '/acceso/restablecer');
    assert.equal(enlace.search, '');
    const token = tokenDelCorreo();
    assert.equal((await restablecer(token)).status, 200);
    assert.equal((await restablecer(token)).status, 400);
    assert.equal(
      (await post('login', { correo: datos.correo, password: passwordNueva }, nativa)).status,
      200,
    );
  } finally {
    config.set('NODE_ENV', 'test');
  }
});
