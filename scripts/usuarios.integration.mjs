import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  usuarioMembresiaRespuestaSchema,
  usuariosListaRespuestaSchema,
  authMeRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const nativa = { 'X-Client': 'native' };
/** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
const seguridad = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/seguridad.js')).href
);
async function iniciar() {
  const datos = await cuentaVerificada();
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  const tokens = await respuesta.json();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  return { datos, cuenta, tokens };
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
/** @param {string} empresa @param {string} usuario @param {string} rol @param {string} estado */
async function agregar(empresa, usuario, rol = 'vendedor', estado = 'activa') {
  let id = '';
  await enEmpresa(empresa, async () => {
    const filas = await cliente.query(
      `INSERT INTO membresia (empresa_id,usuario_id,rol_id,estado,alcance_datos)
      VALUES ($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$3),$4,$5) RETURNING id::text`,
      [empresa, usuario, rol, estado, rol === 'vendedor' ? 'propios' : 'todos'],
    );
    id = filas.rows[0].id;
  });
  return id;
}
/** @param {string} empresa @param {string} usuario @param {string} membresia @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol */
async function sesion(empresa, usuario, membresia, rol) {
  const opaco = seguridad.crearTokenOpaco();
  let id = '';
  await enEmpresa(empresa, async () => {
    const filas = await cliente.query(
      `INSERT INTO sesion (usuario_id,empresa_id,refresh_hash,familia_id,expira_en)
    VALUES ($1,$2,$3,uuidv7(),clock_timestamp()+interval '30 days') RETURNING id::text`,
      [usuario, empresa, opaco.hash],
    );
    id = filas.rows[0].id;
  });
  return {
    access_token: await app
      .get(seguridad.AccessTokenService)
      .crear({ empresa_id: empresa, usuario_id: usuario, membresia_id: membresia, rol }, id),
    refresh_token: opaco.token,
  };
}
/** @param {string} token @param {string} ruta @param {RequestInit} opciones */
function pedir(token = '', ruta = 'usuarios', opciones = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    ...opciones,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...opciones.headers },
  });
}
/** @param {string} token @param {string} id @param {unknown} datos */
function patch(token, id, datos) {
  return pedir(token, `usuarios/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  });
}
/** @param {string} token @param {string} consulta */
async function lista(token, consulta = '') {
  const respuesta = await pedir(token, `usuarios${consulta}`);
  assert.equal(respuesta.status, 200);
  return usuariosListaRespuestaSchema.parse(await respuesta.json());
}
/** @param {string} empresa @param {number} usuarios */
async function cupo(empresa, usuarios) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'limite','usuarios',$2 FROM suscripcion WHERE empresa_id=$1`,
      [empresa, usuarios],
    );
  });
}

test('el dueño lista membresías de su empresa sin hashes ni datos internos de cuenta', async () => {
  const { cuenta, tokens } = await iniciar();
  assert.equal((await pedir()).status, 401);
  const respuesta = await pedir(tokens.access_token);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const cuerpo = usuariosListaRespuestaSchema.parse(await respuesta.json());
  assert.equal(cuerpo.datos.length, 1);
  assert.equal(cuerpo.datos[0]?.id, cuenta.membresia_id);
  assert.equal(cuerpo.datos[0]?.usuario.id, cuenta.usuario_id);
  assert.equal(cuerpo.datos[0]?.rol, 'dueno');
  for (const campo of [
    'password_hash',
    'refresh_hash',
    'familia_id',
    'intentos_fallidos',
    'bloqueado_hasta',
  ])
    assert.equal(JSON.stringify(cuerpo).includes(`"${campo}"`), false);
});

test('lista por cursor con filtros de estado y búsqueda sin repetir membresías', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const c = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  const mc = await agregar(a.cuenta.id, c.cuenta.usuario_id, 'vendedor', 'suspendida');
  const primera = await lista(a.tokens.access_token, '?limit=1');
  assert.equal(primera.datos.length, 1);
  assert.equal(primera.siguiente_cursor, a.cuenta.membresia_id);
  const segunda = await lista(a.tokens.access_token, `?limit=1&cursor=${primera.siguiente_cursor}`);
  assert.equal(segunda.datos[0]?.id, mb);
  const tercera = await lista(a.tokens.access_token, `?limit=1&cursor=${segunda.siguiente_cursor}`);
  assert.equal(tercera.datos[0]?.id, mc);
  assert.equal(tercera.siguiente_cursor, null);
  assert.deepEqual(
    (await lista(a.tokens.access_token, '?estado=suspendida')).datos.map((fila) => fila.id),
    [mc],
  );
  assert.deepEqual(
    (
      await lista(a.tokens.access_token, `?q=${encodeURIComponent(b.datos.correo.toUpperCase())}`)
    ).datos.map((fila) => fila.id),
    [mb],
  );
});

test('vendedor, caja y contador no administran usuarios aunque tengan sesión válida', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador'])) {
    await enEmpresa(a.cuenta.id, async () => {
      await cliente.query(
        'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1',
        [mb, rol],
      );
    });
    const tokens = await sesion(a.cuenta.id, b.cuenta.usuario_id, mb, rol);
    assert.equal((await pedir(tokens.access_token)).status, 403);
    assert.equal(
      (
        await patch(tokens.access_token, a.cuenta.membresia_id, {
          version: 1,
          estado: 'suspendida',
        })
      ).status,
      403,
    );
  }
});

test('dos empresas no comparten listados ni permiten editar la membresía ajena', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const respuestas = await Promise.all([
    pedir(a.tokens.access_token, 'usuarios', { headers: { 'X-Empresa-Id': b.cuenta.id } }),
    pedir(b.tokens.access_token),
  ]);
  const primera = usuariosListaRespuestaSchema.parse(await respuestas[0]?.json());
  const segunda = usuariosListaRespuestaSchema.parse(await respuestas[1]?.json());
  assert.deepEqual(
    primera.datos.map((fila) => fila.id),
    [a.cuenta.membresia_id],
  );
  assert.deepEqual(
    segunda.datos.map((fila) => fila.id),
    [b.cuenta.membresia_id],
  );
  assert.equal(
    (
      await patch(a.tokens.access_token, b.cuenta.membresia_id, {
        version: 1,
        estado: 'suspendida',
      })
    ).status,
    404,
  );
  assert.equal(
    (await patch(a.tokens.access_token, b.cuenta.usuario_id, { version: 1, estado: 'suspendida' }))
      .status,
    404,
  );
});

test('rechaza identidad, perfil global y opciones incoherentes en el cuerpo', async () => {
  const { cuenta, tokens } = await iniciar();
  for (const datos of [
    { version: 1 },
    { version: 1, empresa_id: cuenta.id, rol: 'dueno' },
    { version: 1, correo: 'cambio@ejemplo.invalid' },
    { version: 1, estado: 'invitada' },
    { version: 1, puede_cobrar: true },
    { version: 1, alcance_datos: 'propios' },
  ])
    assert.equal((await patch(tokens.access_token, cuenta.membresia_id, datos)).status, 400);
  assert.equal((await pedir(tokens.access_token, '?empresa_id=ajena')).status, 404);
  assert.equal((await pedir(tokens.access_token, 'usuarios?empresa_id=ajena')).status, 400);
});

test('una edición con versión anterior no sobrescribe el cambio confirmado', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  const respuesta = await patch(a.tokens.access_token, mb, { version: 1, puede_cobrar: true });
  assert.equal(respuesta.status, 200);
  assert.equal(usuarioMembresiaRespuestaSchema.parse(await respuesta.json()).version, 2);
  const conflicto = await patch(a.tokens.access_token, mb, { version: 1, puede_cobrar: false });
  assert.equal(conflicto.status, 409);
  assert.equal((await conflicto.json()).code, 'VERSION_CONFLICT');
  assert.equal(
    (await lista(a.tokens.access_token)).datos.find((fila) => fila.id === mb)?.puede_cobrar,
    true,
  );
});

test('el dueño configura vendedor y cambiar de rol limpia opciones sin cambiar otros negocios', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  const tokensB = await sesion(a.cuenta.id, b.cuenta.usuario_id, mb, 'vendedor');
  assert.equal(
    (
      await patch(a.tokens.access_token, mb, {
        version: 1,
        alcance_datos: 'todos',
        puede_cobrar: true,
      })
    ).status,
    200,
  );
  const perfil = authMeRespuestaSchema.parse(
    await (await pedir(tokensB.access_token, 'me')).json(),
  );
  assert.deepEqual(
    perfil.permisos.find((fila) => fila.clave === 'clientes.ver'),
    { clave: 'clientes.ver', alcance: 'todos' },
  );
  assert.ok(perfil.permisos.some((fila) => fila.clave === 'cobranza.cobrar'));
  const cambio = await patch(a.tokens.access_token, mb, { version: 2, rol: 'caja_almacen' });
  assert.equal(cambio.status, 200);
  const fila = usuarioMembresiaRespuestaSchema.parse(await cambio.json());
  assert.equal(fila.puede_cobrar, false);
  assert.equal(fila.alcance_datos, 'todos');
  assert.equal((await pedir(tokensB.access_token, 'me')).status, 401);
  const refresh = await post('refresh', { refresh_token: tokensB.refresh_token }, nativa);
  assert.equal(refresh.status, 200);
  const nuevos = await refresh.json();
  assert.equal(
    authMeRespuestaSchema.parse(await (await pedir(nuevos.access_token, 'me')).json()).membresia
      .rol,
    'caja_almacen',
  );
  assert.equal((await pedir(b.tokens.access_token, 'me')).status, 200);
});

test('suspender cierra solo sus sesiones de esa empresa y reactivar exige cupo sin revivir tokens', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  const tokensB = await sesion(a.cuenta.id, b.cuenta.usuario_id, mb, 'vendedor');
  assert.equal(
    (await patch(a.tokens.access_token, mb, { version: 1, estado: 'suspendida' })).status,
    200,
  );
  assert.equal((await pedir(tokensB.access_token, 'me')).status, 401);
  assert.equal(
    (await post('refresh', { refresh_token: tokensB.refresh_token }, nativa)).status,
    401,
  );
  assert.equal((await pedir(b.tokens.access_token, 'me')).status, 200);
  const sinCupo = await patch(a.tokens.access_token, mb, { version: 2, estado: 'activa' });
  assert.equal(sinCupo.status, 403);
  assert.equal((await sinCupo.json()).code, 'LIMITE_DEL_PLAN');
  await cupo(a.cuenta.id, 2);
  assert.equal(
    (await patch(a.tokens.access_token, mb, { version: 2, estado: 'activa' })).status,
    200,
  );
  assert.equal((await pedir(tokensB.access_token, 'me')).status, 401);
  assert.equal(
    (await post('refresh', { refresh_token: tokensB.refresh_token }, nativa)).status,
    401,
  );
});

test('activar el rol Contador requiere su capacidad y un rechazo no cambia versión ni rol', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  const respuesta = await patch(a.tokens.access_token, mb, { version: 1, rol: 'contador' });
  assert.equal(respuesta.status, 403);
  assert.equal((await respuesta.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
      [a.cuenta.id],
    );
  });
  const cambio = await patch(a.tokens.access_token, mb, { version: 1, rol: 'contador' });
  assert.equal(cambio.status, 200);
  assert.equal(usuarioMembresiaRespuestaSchema.parse(await cambio.json()).rol, 'contador');
});

test('el último dueño activo no puede bajar, suspenderse ni cambiar a vendedor', async () => {
  const { cuenta, tokens } = await iniciar();
  for (const cambios of [{ estado: 'baja' }, { estado: 'suspendida' }, { rol: 'vendedor' }]) {
    const respuesta = await patch(tokens.access_token, cuenta.membresia_id, {
      version: 1,
      ...cambios,
    });
    assert.equal(respuesta.status, 409);
    assert.equal((await respuesta.json()).code, 'ESTADO_INVALIDO');
  }
});

test('dos dueños que se degradan simultáneamente conservan al menos uno activo', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id, 'dueno');
  const tokensB = await sesion(a.cuenta.id, b.cuenta.usuario_id, mb, 'dueno');
  const respuestas = await Promise.all([
    patch(a.tokens.access_token, a.cuenta.membresia_id, { version: 1, rol: 'vendedor' }),
    patch(tokensB.access_token, mb, { version: 1, rol: 'vendedor' }),
  ]);
  assert.deepEqual(respuestas.map((respuesta) => respuesta.status).sort(), [200, 409]);
  await enEmpresa(a.cuenta.id, async () => {
    const filas = await cliente.query(
      "SELECT count(*)::int AS total FROM membresia m JOIN rol r ON r.id=m.rol_id WHERE m.empresa_id=$1 AND m.estado='activa' AND r.clave='dueno'",
      [a.cuenta.id],
    );
    assert.equal(filas.rows[0].total, 1);
  });
});

test('suscripción vencida permite listar pero impide guardar cambios de membresía', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [cuenta.id]);
  });
  assert.equal((await pedir(tokens.access_token)).status, 200);
  assert.equal(
    (await patch(tokens.access_token, cuenta.membresia_id, { version: 1, rol: 'dueno' })).status,
    403,
  );
});

test('dos reactivaciones compiten por un lugar y solo una consume el cupo', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const c = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id, 'vendedor', 'suspendida');
  const mc = await agregar(a.cuenta.id, c.cuenta.usuario_id, 'vendedor', 'suspendida');
  await cupo(a.cuenta.id, 2);
  const respuestas = await Promise.all([
    patch(a.tokens.access_token, mb, { version: 1, estado: 'activa' }),
    patch(a.tokens.access_token, mc, { version: 1, estado: 'activa' }),
  ]);
  assert.deepEqual(respuestas.map((respuesta) => respuesta.status).sort(), [200, 403]);
  assert.equal((await lista(a.tokens.access_token, '?estado=activa')).datos.length, 2);
});

test('refresh concurrente con suspensión no deja una sesión reutilizable al reactivar', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const mb = await agregar(a.cuenta.id, b.cuenta.usuario_id);
  const tokensB = await sesion(a.cuenta.id, b.cuenta.usuario_id, mb, 'vendedor');
  const [cambio, refresh] = await Promise.all([
    patch(a.tokens.access_token, mb, { version: 1, estado: 'suspendida' }),
    post('refresh', { refresh_token: tokensB.refresh_token }, nativa),
  ]);
  assert.equal(cambio?.status, 200);
  assert.ok(refresh && [200, 401].includes(refresh.status));
  const nuevos = refresh.status === 200 ? await refresh.json() : tokensB;
  await cupo(a.cuenta.id, 2);
  assert.equal(
    (await patch(a.tokens.access_token, mb, { version: 2, estado: 'activa' })).status,
    200,
  );
  assert.equal((await pedir(nuevos.access_token, 'me')).status, 401);
  assert.equal(
    (await post('refresh', { refresh_token: nuevos.refresh_token }, nativa)).status,
    401,
  );
});
