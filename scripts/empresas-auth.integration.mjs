import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import {
  cliente,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
  correos,
  tokenDelCorreo,
} from './auth-fixture.mjs';
import { authEmpresasRespuestaSchema, crearId } from '../packages/shared/dist/index.js';
import valores from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };

const nativa = { 'X-Client': 'native' };
const origenWeb = 'http://localhost:8100';
async function iniciar() {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const respuesta = await post('login', datosLogin(datos), nativa);
  assert.equal(respuesta.status, 200);
  return { datos, cuenta, tokens: await respuesta.json() };
}
/** @param {{correo:string,password:string}} datos */
const datosLogin = ({ correo, password }) => ({ correo, password });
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
/** @param {{id:string,membresia_id:string}} empresa @param {string} usuario */
async function vincular(empresa, usuario) {
  let id = '';
  await enEmpresa(empresa.id, async () => {
    const fila = await cliente.query(
      `INSERT INTO membresia(empresa_id,usuario_id,rol_id,creado_por,alcance_datos)
       VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'),$3,'propios') RETURNING id`,
      [empresa.id, usuario, empresa.membresia_id],
    );
    id = fila.rows[0].id;
  });
  return id;
}
async function dosEmpresas() {
  const a = await iniciar();
  const b = await iniciar();
  const membresia = await vincular(b.cuenta, a.cuenta.usuario_id);
  return { a, b, membresia };
}
/** @param {string} refresh @param {Record<string,unknown>} entrada @param {Record<string,string>} headers */
function listar(refresh, entrada = {}, headers = {}) {
  return post('empresas', { refresh_token: refresh, ...entrada }, { ...nativa, ...headers });
}
/** @param {string} refresh @param {string} membresia @param {Record<string,string>} headers */
function cambiar(refresh, membresia, headers = {}) {
  return post(
    'cambiar-empresa',
    { refresh_token: refresh, membresia_id: membresia },
    { ...nativa, ...headers },
  );
}
/** @param {string} access */
function me(access) {
  return fetch(`${origen.replace(/\/auth$/, '')}/me`, {
    headers: { Authorization: `Bearer ${access}` },
  });
}
/** @param {string} refresh */
const renovar = (refresh) => post('refresh', { refresh_token: refresh }, nativa);
/** @param {string} usuario */
async function sesiones(usuario) {
  return (
    await cliente.query('SELECT * FROM sesion WHERE usuario_id=$1 ORDER BY creado_en,id', [usuario])
  ).rows;
}

test('consulta solo membresías propias vigentes, sin rotar la sesión y con cursor', async () => {
  const { a, b, membresia } = await dosEmpresas();
  const respuesta = await listar(a.tokens.refresh_token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  assert.equal(respuesta.headers.get('set-cookie'), null);
  const lista = authEmpresasRespuestaSchema.parse(await respuesta.json());
  assert.deepEqual(
    lista.datos.map((d) => [d.empresa.id, d.membresia_id, d.rol, d.actual]),
    [
      [a.cuenta.id, a.cuenta.membresia_id, 'dueno', true],
      [b.cuenta.id, membresia, 'vendedor', false],
    ],
  );
  assert.equal(lista.siguiente_cursor, null);
  assert.ok(!JSON.stringify(lista).includes(b.cuenta.usuario_id));
  const primera = await (await listar(a.tokens.refresh_token, { limit: 1 })).json();
  const segunda = await (
    await listar(a.tokens.refresh_token, { limit: 1, cursor: primera.siguiente_cursor })
  ).json();
  assert.equal(primera.datos.length, 1);
  assert.equal(segunda.datos.length, 1);
  assert.equal(segunda.siguiente_cursor, null);
  assert.notEqual(primera.datos[0].membresia_id, segunda.datos[0].membresia_id);
  assert.equal((await sesiones(a.cuenta.usuario_id)).length, 1);
  assert.equal((await me(a.tokens.access_token)).status, 200);
});

test('cambiar empresa rota los tokens y el rol, conserva familia/vencimiento e invalida el JWT previo', async () => {
  const { a, b, membresia } = await dosEmpresas();
  const antes = (await sesiones(a.cuenta.usuario_id))[0];
  const respuesta = await cambiar(a.tokens.refresh_token, membresia, {
    Authorization: `Bearer ${b.tokens.access_token}`,
    'X-Empresa-Id': a.cuenta.id,
  });
  assert.equal(respuesta.status, 200);
  const nuevos = await respuesta.json();
  assert.notEqual(nuevos.access_token, a.tokens.access_token);
  assert.notEqual(nuevos.refresh_token, a.tokens.refresh_token);
  const perfil = await me(nuevos.access_token);
  assert.equal(perfil.status, 200);
  const datos = await perfil.json();
  assert.equal(datos.usuario.id, a.cuenta.usuario_id);
  assert.equal(datos.empresa.id, b.cuenta.id);
  assert.equal(datos.membresia.id, membresia);
  assert.equal(datos.membresia.rol, 'vendedor');
  assert.equal((await me(a.tokens.access_token)).status, 401);
  const despues = await sesiones(a.cuenta.usuario_id);
  assert.equal(despues.length, 2);
  assert.ok(despues[0].usada_en && despues[0].revocada_en);
  assert.equal(despues[1].empresa_id, b.cuenta.id);
  assert.equal(despues[1].familia_id, antes.familia_id);
  assert.deepEqual(despues[1].expira_en, antes.expira_en);
  assert.equal(
    despues[1].refresh_hash,
    createHash('sha256').update(nuevos.refresh_token).digest('hex'),
  );
  const lista = authEmpresasRespuestaSchema.parse(
    await (await listar(nuevos.refresh_token)).json(),
  );
  const actual = lista.datos.find((d) => d.actual);
  assert.ok(actual);
  assert.equal(actual.membresia_id, membresia);
  const vuelta = await cambiar(nuevos.refresh_token, a.cuenta.membresia_id);
  assert.equal(vuelta.status, 200);
  assert.equal(
    (await (await me((await vuelta.json()).access_token)).json()).empresa.id,
    a.cuenta.id,
  );
});

test('una membresía ajena o inexistente devuelve el mismo 404 sin consumir la sesión propia', async () => {
  const { a, b } = await dosEmpresas();
  for (const id of [b.cuenta.membresia_id, crearId()]) {
    const respuesta = await cambiar(a.tokens.refresh_token, id);
    assert.equal(respuesta.status, 404);
    assert.equal((await respuesta.json()).code, 'NO_ENCONTRADO');
  }
  const invalida = await post(
    'cambiar-empresa',
    {
      refresh_token: a.tokens.refresh_token,
      membresia_id: a.cuenta.membresia_id,
      empresa_id: b.cuenta.id,
    },
    nativa,
  );
  assert.equal(invalida.status, 400);
  assert.equal((await sesiones(a.cuenta.usuario_id)).length, 1);
  assert.equal((await renovar(a.tokens.refresh_token)).status, 200);
  assert.equal((await me(b.tokens.access_token)).status, 200);
});

test('rechaza destino suspendido, de baja, eliminado, fuera de vigencia o con empresa inactiva', async () => {
  const { a, b, membresia } = await dosEmpresas();
  const ahora = Date.now();
  for (const [estado, eliminado, desde, hasta, empresa] of [
    ['suspendida', null, new Date(ahora - 1000), null, 'activa'],
    ['baja', null, new Date(ahora - 1000), null, 'activa'],
    ['activa', new Date(), new Date(ahora - 1000), null, 'activa'],
    ['activa', null, new Date(ahora + 86400000), null, 'activa'],
    ['activa', null, new Date(ahora - 86400000), new Date(ahora - 1000), 'activa'],
    ['activa', null, new Date(ahora - 1000), null, 'suspendida'],
  ]) {
    await enEmpresa(b.cuenta.id, async () => {
      await cliente.query(
        'UPDATE membresia SET estado=$2,eliminado_en=$3,desde=$4,hasta=$5 WHERE id=$1',
        [membresia, estado, eliminado, desde, hasta],
      );
      await cliente.query('UPDATE empresa SET estado=$2 WHERE id=$1', [b.cuenta.id, empresa]);
    });
    assert.equal((await cambiar(a.tokens.refresh_token, membresia)).status, 404);
    const lista = authEmpresasRespuestaSchema.parse(
      await (await listar(a.tokens.refresh_token)).json(),
    );
    assert.deepEqual(
      lista.datos.map((d) => d.empresa.id),
      [a.cuenta.id],
    );
  }
  assert.equal((await sesiones(a.cuenta.usuario_id)).length, 1);
});

test('reutilizar el refresh anterior al cambio revoca la familia entre empresas y conserva otro dispositivo', async () => {
  const { a, membresia } = await dosEmpresas();
  const otro = await (await post('login', datosLogin(a.datos), nativa)).json();
  const nuevo = await (await cambiar(a.tokens.refresh_token, membresia)).json();
  assert.equal((await listar(a.tokens.refresh_token)).status, 401);
  assert.equal((await renovar(nuevo.refresh_token)).status, 401);
  assert.equal((await me(nuevo.access_token)).status, 401);
  assert.equal((await renovar(otro.refresh_token)).status, 200);
});

test('dos cambios simultáneos detectan reutilización y no dejan una familia utilizable', async () => {
  const { a, membresia } = await dosEmpresas();
  const respuestas = await Promise.all([
    cambiar(a.tokens.refresh_token, membresia),
    cambiar(a.tokens.refresh_token, membresia),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 401]);
  const exitosa = respuestas.find((r) => r.status === 200);
  assert.ok(exitosa);
  const nuevos = await exitosa.json();
  assert.equal((await renovar(nuevos.refresh_token)).status, 401);
  assert.ok((await sesiones(a.cuenta.usuario_id)).every((s) => s.revocada_en));
});

test('refresh y cambio simultáneos comparten la exclusión y revocación por reutilización', async () => {
  const { a, membresia } = await dosEmpresas();
  const respuestas = await Promise.all([
    cambiar(a.tokens.refresh_token, membresia),
    renovar(a.tokens.refresh_token),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 401]);
  const exitosa = respuestas.find((r) => r.status === 200);
  assert.ok(exitosa);
  assert.equal((await listar((await exitosa.json()).refresh_token)).status, 401);
});

test('una membresía origen suspendida no autoriza listar ni cambiar a otro negocio', async () => {
  const { a, membresia } = await dosEmpresas();
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
      a.cuenta.membresia_id,
    ]);
  });
  assert.equal((await listar(a.tokens.refresh_token)).status, 401);
  assert.equal((await cambiar(a.tokens.refresh_token, membresia)).status, 401);
  assert.ok((await sesiones(a.cuenta.usuario_id)).every((s) => s.revocada_en));
});

test('cuenta bloqueada, correo sin verificar y refresh vencido no autorizan consultar empresas', async () => {
  const a = await iniciar();
  await cliente.query("UPDATE usuario SET estado='bloqueado' WHERE id=$1", [a.cuenta.usuario_id]);
  assert.equal((await listar(a.tokens.refresh_token)).status, 401);
  await cliente.query("UPDATE usuario SET estado='activo' WHERE id=$1", [a.cuenta.usuario_id]);
  const otra = await (await post('login', datosLogin(a.datos), nativa)).json();
  await cliente.query('UPDATE usuario SET correo_verificado_en=NULL WHERE id=$1', [
    a.cuenta.usuario_id,
  ]);
  assert.equal((await cambiar(otra.refresh_token, a.cuenta.membresia_id)).status, 401);
  await cliente.query('UPDATE usuario SET correo_verificado_en=now() WHERE id=$1', [
    a.cuenta.usuario_id,
  ]);
  const vencida = await (await post('login', datosLogin(a.datos), nativa)).json();
  await cliente.query(
    "UPDATE sesion SET creado_en=now()-interval '2 days',expira_en=now()-interval '1 day' WHERE usuario_id=$1",
    [a.cuenta.usuario_id],
  );
  assert.equal((await listar(vencida.refresh_token)).status, 401);
});

test('la PWA lista sin rotar cookie, comprueba Origin y cambia con otra cookie HttpOnly', async () => {
  const { a, membresia } = await dosEmpresas();
  const login = await post('login', datosLogin(a.datos));
  const tokens = await login.json();
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  for (const ruta of ['empresas', 'cambiar-empresa']) {
    for (const Origin of [undefined, 'https://ajeno.ejemplo.invalid']) {
      const respuesta = await post(ruta, ruta === 'empresas' ? {} : { membresia_id: membresia }, {
        Cookie: cookie,
        ...(Origin ? { Origin } : {}),
      });
      assert.equal(respuesta.status, 403);
      assert.equal(respuesta.headers.get('set-cookie'), null);
    }
  }
  const lista = await post('empresas', {}, { Cookie: cookie, Origin: origenWeb });
  assert.equal(lista.status, 200);
  assert.equal(lista.headers.get('set-cookie'), null);
  const cambio = await post(
    'cambiar-empresa',
    { membresia_id: membresia },
    { Cookie: cookie, Origin: origenWeb },
  );
  assert.equal(cambio.status, 200);
  const nuevaCookie = cambio.headers.get('set-cookie');
  assert.ok(nuevaCookie && !nuevaCookie.startsWith(cookie));
  assert.match(nuevaCookie, /HttpOnly/);
  assert.match(nuevaCookie, /SameSite=Lax/);
  assert.match(nuevaCookie, /Path=\/api\/v1\/auth/);
  assert.equal((await cambio.json()).refresh_token, undefined);
  assert.equal((await me(tokens.access_token)).status, 401);
});

test('JWT y cabeceras no sustituyen al refresh ni permiten elegir otra identidad', async () => {
  const { a, b, membresia } = await dosEmpresas();
  const headers = {
    ...nativa,
    Authorization: `Bearer ${a.tokens.access_token}`,
    Cookie: `nucleo_refresh=${a.tokens.refresh_token}`,
    'X-Empresa-Id': b.cuenta.id,
  };
  assert.equal((await post('empresas', {}, headers)).status, 401);
  assert.equal((await post('cambiar-empresa', { membresia_id: membresia }, headers)).status, 401);
  const lista = await listar(b.tokens.refresh_token, {}, headers);
  assert.equal(lista.status, 200);
  assert.deepEqual(
    authEmpresasRespuestaSchema.parse(await lista.json()).datos.map((d) => d.empresa.id),
    [b.cuenta.id],
  );
  assert.equal(
    (await post('empresas', { refresh_token: a.tokens.refresh_token }, { Origin: origenWeb }))
      .status,
    400,
  );
  for (const datos of [{ limit: 51 }, { cursor: 'ajeno' }, { usuario_id: b.cuenta.usuario_id }])
    assert.equal((await listar(a.tokens.refresh_token, datos)).status, 400);
});

test('el cursor avanza por membresías inactivas y la conexión no conserva su empresa', async () => {
  const { a, b, membresia } = await dosEmpresas();
  const c = await iniciar();
  const tercera = await vincular(c.cuenta, a.cuenta.usuario_id);
  await enEmpresa(b.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [membresia]);
  });
  const primera = await (await listar(a.tokens.refresh_token, { limit: 1 })).json();
  const segunda = await (
    await listar(a.tokens.refresh_token, { limit: 1, cursor: primera.siguiente_cursor })
  ).json();
  assert.deepEqual(segunda.datos, []);
  assert.equal(segunda.siguiente_cursor, membresia);
  const ultima = await (
    await listar(a.tokens.refresh_token, { limit: 1, cursor: segunda.siguiente_cursor })
  ).json();
  assert.equal(ultima.datos[0].membresia_id, tercera);
  assert.equal(ultima.siguiente_cursor, null);
  assert.equal(
    (await cliente.query("SELECT NULLIF(current_setting('app.empresa_id',true),'') AS empresa"))
      .rows[0].empresa,
    null,
  );
});

test('aceptar una invitación con cuenta existente permite cambiar al negocio invitador', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await enEmpresa(b.cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [b.cuenta.id],
    );
  });
  correos.length = 0;
  const invitacion = await fetch(`${origen.replace(/\/auth$/, '')}/invitaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${b.tokens.access_token}`,
    },
    body: JSON.stringify({ correo: a.datos.correo, rol: 'vendedor' }),
  });
  assert.equal(invitacion.status, 202);
  const aceptada = await fetch(`${origen.replace(/\/auth$/, '')}/invitaciones/aceptar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: tokenDelCorreo(),
      password: a.datos.password,
      acepta_terminos: true,
      terminos_version: valores.documentos.version,
      acepta_aviso_privacidad: true,
      aviso_privacidad_version: valores.documentos.version,
      devolver_membresia: true,
    }),
  });
  assert.equal(aceptada.status, 200);
  const lista = authEmpresasRespuestaSchema.parse(
    await (await listar(a.tokens.refresh_token)).json(),
  );
  const destino = lista.datos.find((d) => d.empresa.id === b.cuenta.id);
  assert.ok(destino);
  assert.equal((await aceptada.json()).membresia_id, destino.membresia_id);
  const login = await post(
    'login',
    { ...datosLogin(a.datos), membresia_id: destino.membresia_id },
    nativa,
  );
  assert.equal(login.status, 200);
  const perfil = await (await me((await login.json()).access_token)).json();
  assert.equal(perfil.empresa.id, b.cuenta.id);
  assert.equal(perfil.membresia.rol, 'vendedor');
  const ajena = await post(
    'login',
    { ...datosLogin(a.datos), membresia_id: b.cuenta.membresia_id },
    nativa,
  );
  assert.equal(ajena.status, 403);
  const cambio = await cambiar(a.tokens.refresh_token, destino.membresia_id);
  assert.equal(cambio.status, 200);
  assert.equal(
    (await (await me((await cambio.json()).access_token)).json()).empresa.id,
    b.cuenta.id,
  );
});
