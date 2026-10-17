import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import {
  cliente,
  correos,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
  post,
  provocarFallaCorreo,
  tokenDelCorreo,
} from './auth-fixture.mjs';
import valores from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };
import {
  authMeRespuestaSchema,
  authMensajeRespuestaSchema,
} from '../packages/shared/dist/index.js';

const passwordNueva = 'Frase de invitación segura 83';
const nativa = { 'X-Client': 'native' };
const nuevoCorreo = () => `invitado-${randomUUID()}@ejemplo.invalid`;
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
/** @param {string} empresa @param {string} plan */
async function plan(empresa, plan) {
  await enEmpresa(empresa, async () => {
    await cliente.query(
      'UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave=$2) WHERE empresa_id=$1',
      [empresa, plan],
    );
  });
}
async function iniciar(clave = 'inicio') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await plan(cuenta.id, clave);
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  return { cuenta, datos, tokens: await respuesta.json() };
}
/** @param {string} token @param {unknown} datos */
function crear(token, datos) {
  return fetch(`${origen.replace(/\/auth$/, '')}/invitaciones`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(datos),
  });
}
/** @param {string} token @param {string} correo @param {string} rol */
async function emitir(token, correo, rol = 'vendedor') {
  correos.length = 0;
  const respuesta = await crear(token, { correo, rol });
  assert.equal(respuesta.status, 202);
  assert.deepEqual(Object.keys(authMensajeRespuestaSchema.parse(await respuesta.json())), [
    'mensaje',
  ]);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  assert.equal(correos.length, 1);
  assert.equal(correos[0]?.destinatario, correo.toLowerCase());
  return tokenDelCorreo();
}
/** @param {string} token @param {Record<string,unknown>} cambios @param {Record<string,string>} cabeceras */
function aceptar(token, cambios = {}, cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/invitaciones/aceptar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabeceras },
    body: JSON.stringify({
      token,
      password: passwordNueva,
      nombre: 'Persona invitada sintética',
      acepta_terminos: true,
      terminos_version: valores.documentos.version,
      acepta_aviso_privacidad: true,
      aviso_privacidad_version: valores.documentos.version,
      ...cambios,
    }),
  });
}
/** @param {string} empresa @param {string} correo */
async function filasInvitacion(empresa, correo) {
  /** @type {Array<{id:string,aceptada_en:Date|null,eliminado_en:Date|null,token_hash:string,expira_en:Date,creado_en:Date}>} */
  let filas = [];
  await enEmpresa(empresa, async () => {
    filas = (
      await cliente.query(
        'SELECT id,aceptada_en,eliminado_en,token_hash,expira_en,creado_en FROM invitacion WHERE empresa_id=$1 AND correo=$2 ORDER BY creado_en,id',
        [empresa, correo],
      )
    ).rows;
  });
  return filas;
}
/** @param {string} empresa @param {string} correo */
async function miembro(empresa, correo) {
  /** @type {Array<{id:string,usuario_id:string,rol:string,alcance_datos:string,puede_cobrar:boolean}>} */
  let filas = [];
  await enEmpresa(empresa, async () => {
    filas = (
      await cliente.query(
        'SELECT m.id,m.usuario_id,r.clave AS rol,m.alcance_datos,m.puede_cobrar FROM membresia m JOIN usuario u ON u.id=m.usuario_id JOIN rol r ON r.id=m.rol_id WHERE m.empresa_id=$1 AND u.correo=$2',
        [empresa, correo],
      )
    ).rows;
  });
  return filas[0];
}
/** @param {string} correo */
async function cuentaExiste(correo) {
  return (await cliente.query('SELECT id FROM usuario WHERE correo=$1', [correo])).rowCount;
}

test('invitar entrega solo mensaje y guarda un hash, con enlace sin token en la consulta', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo.toUpperCase());
  const filas = await filasInvitacion(a.cuenta.id, correo);
  assert.equal(filas.length, 1);
  assert.notEqual(filas[0]?.token_hash, token);
  assert.match(filas[0]?.token_hash ?? '', /^[a-f0-9]{64}$/);
  assert.ok(
    filas[0] && filas[0].expira_en.getTime() - filas[0].creado_en.getTime() > 6.9 * 86400000,
  );
  assert.equal(await cuentaExiste(correo), 0);
});

test('aceptar crea y verifica una cuenta con consentimiento, sin abrir sesión ni filtrar secretos', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  const respuesta = await aceptar(token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('set-cookie'), null);
  assert.deepEqual(Object.keys(authMensajeRespuestaSchema.parse(await respuesta.json())), [
    'mensaje',
  ]);
  const m = await miembro(a.cuenta.id, correo);
  assert.ok(m);
  assert.equal(m.rol, 'vendedor');
  assert.equal(m.alcance_datos, 'propios');
  assert.equal(m.puede_cobrar, false);
  await enEmpresa(a.cuenta.id, async () => {
    assert.ok(
      (await cliente.query('SELECT correo_verificado_en FROM usuario WHERE id=$1', [m.usuario_id]))
        .rows[0].correo_verificado_en,
    );
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM consentimiento WHERE empresa_id=$1 AND usuario_id=$2 AND finalidad='principal' AND otorgado=true",
          [a.cuenta.id, m.usuario_id],
        )
      ).rowCount,
      1,
    );
  });
  assert.ok((await filasInvitacion(a.cuenta.id, correo))[0]?.aceptada_en);
  const acceso = await post('login', { correo, password: passwordNueva }, nativa);
  assert.equal(acceso.status, 200);
  const tokens = await acceso.json();
  const perfil = await fetch(`${origen.replace(/\/auth$/, '')}/me`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  assert.equal(authMeRespuestaSchema.parse(await perfil.json()).empresa.id, a.cuenta.id);
  assert.equal((await aceptar(token)).status, 401);
});

test('aceptar con cuenta existente exige su contraseña y conserva perfil, clave y otros negocios', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const original = (
    await cliente.query('SELECT nombre,password_hash FROM usuario WHERE id=$1', [
      b.cuenta.usuario_id,
    ])
  ).rows[0];
  const token = await emitir(a.tokens.access_token, b.datos.correo, 'caja_almacen');
  assert.equal((await aceptar(token)).status, 401);
  assert.equal(await miembro(a.cuenta.id, b.datos.correo), undefined);
  assert.equal(
    (await aceptar(token, { password: b.datos.password, nombre: 'Nombre que no se debe aplicar' }))
      .status,
    200,
  );
  assert.equal((await miembro(a.cuenta.id, b.datos.correo))?.usuario_id, b.cuenta.usuario_id);
  assert.deepEqual(
    (
      await cliente.query('SELECT nombre,password_hash FROM usuario WHERE id=$1', [
        b.cuenta.usuario_id,
      ])
    ).rows[0],
    original,
  );
  assert.ok(await miembro(b.cuenta.id, b.datos.correo));
});

test('una cuenta nueva requiere nombre y acepta con el mismo enlace tras corregirlo', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  assert.equal((await aceptar(token, { nombre: undefined })).status, 400);
  assert.equal(await cuentaExiste(correo), 0);
  assert.equal((await aceptar(token)).status, 200);
});

test('plan Gratis impide invitar otro usuario y Contador requiere su capacidad', async () => {
  const a = await iniciar('gratis');
  const correo = nuevoCorreo();
  correos.length = 0;
  const sinCupo = await crear(a.tokens.access_token, { correo, rol: 'vendedor' });
  assert.equal(sinCupo.status, 403);
  assert.equal((await sinCupo.json()).code, 'LIMITE_DEL_PLAN');
  assert.equal(correos.length, 0);
  assert.equal((await filasInvitacion(a.cuenta.id, correo)).length, 0);
  await plan(a.cuenta.id, 'inicio');
  const sinCapacidad = await crear(a.tokens.access_token, { correo, rol: 'contador' });
  assert.equal(sinCapacidad.status, 403);
  assert.equal((await sinCapacidad.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
});

test('perder la capacidad Contador antes de aceptar no consume invitación ni crea cuenta', async () => {
  const a = await iniciar('negocio');
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo, 'contador');
  await plan(a.cuenta.id, 'inicio');
  const bloqueada = await aceptar(token);
  assert.equal(bloqueada.status, 403);
  assert.equal((await bloqueada.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
  assert.equal(await cuentaExiste(correo), 0);
  assert.equal((await filasInvitacion(a.cuenta.id, correo))[0]?.aceptada_en, null);
  await plan(a.cuenta.id, 'negocio');
  assert.equal((await aceptar(token)).status, 200);
  assert.equal((await miembro(a.cuenta.id, correo))?.rol, 'contador');
});

test('dos aceptaciones compiten por un lugar sin crear cuentas huérfanas', async () => {
  const a = await iniciar();
  const uno = nuevoCorreo();
  const dos = nuevoCorreo();
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO suscripcion_ajuste (empresa_id,suscripcion_id,tipo,clave,valor)
    SELECT empresa_id,id,'limite','usuarios',2 FROM suscripcion WHERE empresa_id=$1`,
      [a.cuenta.id],
    );
  });
  const t1 = await emitir(a.tokens.access_token, uno);
  const t2 = await emitir(a.tokens.access_token, dos);
  const respuestas = await Promise.all([aceptar(t1), aceptar(t2)]);
  assert.deepEqual(respuestas.map((respuesta) => respuesta.status).sort(), [200, 403]);
  assert.equal(Number(await cuentaExiste(uno)) + Number(await cuentaExiste(dos)), 1);
  assert.equal(
    Number(!!(await miembro(a.cuenta.id, uno))) + Number(!!(await miembro(a.cuenta.id, dos))),
    1,
  );
});

test('dos usos simultáneos del enlace crean una sola membresía y un solo consentimiento', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  const respuestas = await Promise.all([aceptar(token), aceptar(token)]);
  assert.deepEqual(respuestas.map((respuesta) => respuesta.status).sort(), [200, 401]);
  const m = await miembro(a.cuenta.id, correo);
  assert.ok(m);
  await enEmpresa(a.cuenta.id, async () => {
    assert.equal(
      (
        await cliente.query('SELECT id FROM consentimiento WHERE empresa_id=$1 AND usuario_id=$2', [
          a.cuenta.id,
          m.usuario_id,
        ])
      ).rowCount,
      1,
    );
  });
});

test('reenviar invalida el enlace anterior y una falla de correo revierte el reemplazo', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const anterior = await emitir(a.tokens.access_token, correo);
  const actual = await emitir(a.tokens.access_token, correo);
  assert.equal((await aceptar(anterior)).status, 401);
  provocarFallaCorreo();
  assert.equal((await crear(a.tokens.access_token, { correo, rol: 'vendedor' })).status, 500);
  assert.equal((await aceptar(actual)).status, 200);
});

test('enlace vencido o eliminado no permite crear la cuenta', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      "UPDATE invitacion SET creado_en=clock_timestamp()-interval '2 days',expira_en=clock_timestamp()-interval '1 day' WHERE empresa_id=$1",
      [a.cuenta.id],
    );
  });
  assert.equal((await aceptar(token)).status, 401);
  assert.equal(await cuentaExiste(correo), 0);
  const nuevo = await emitir(a.tokens.access_token, correo);
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      'UPDATE invitacion SET eliminado_en=clock_timestamp() WHERE empresa_id=$1',
      [a.cuenta.id],
    );
  });
  assert.equal((await aceptar(nuevo)).status, 401);
  assert.equal(await cuentaExiste(correo), 0);
});

test('un invitador sin permiso vigente o una empresa suspendida no conceden acceso', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor') WHERE id=$1",
      [a.cuenta.membresia_id],
    );
  });
  assert.equal((await aceptar(token)).status, 401);
  assert.equal(await cuentaExiste(correo), 0);
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='dueno') WHERE id=$1",
      [a.cuenta.membresia_id],
    );
    await cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [a.cuenta.id]);
  });
  assert.equal((await aceptar(token)).status, 401);
  assert.equal(await cuentaExiste(correo), 0);
});

test('suscripción vencida impide aceptar aunque el enlace siga vigente', async () => {
  const a = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      a.cuenta.id,
    ]);
  });
  assert.equal((await aceptar(token)).status, 403);
  assert.equal(await cuentaExiste(correo), 0);
});

test('el destinatario acepta documentos vigentes y no puede elegir empresa ni rol', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const correo = nuevoCorreo();
  const token = await emitir(a.tokens.access_token, correo);
  assert.equal((await aceptar(token, { acepta_aviso_privacidad: false })).status, 400);
  assert.equal((await aceptar(token, { empresa_id: b.cuenta.id })).status, 400);
  assert.equal((await aceptar(token, { terminos_version: 'version-vieja' })).status, 409);
  assert.equal(
    (
      await aceptar(
        token,
        {},
        { 'X-Empresa-Id': b.cuenta.id, Authorization: `Bearer ${b.tokens.access_token}` },
      )
    ).status,
    200,
  );
  assert.ok(await miembro(a.cuenta.id, correo));
  assert.equal(await miembro(b.cuenta.id, correo), undefined);
});

test('un miembro activo no recibe otra invitación ni cambia de rol por repetir el envío', async () => {
  const a = await iniciar('gratis');
  correos.length = 0;
  assert.equal(
    (await crear(a.tokens.access_token, { correo: a.datos.correo, rol: 'vendedor' })).status,
    202,
  );
  assert.equal(correos.length, 0);
  assert.equal((await miembro(a.cuenta.id, a.datos.correo))?.rol, 'dueno');
});

test('invitar requiere sesión y el cuerpo no admite rol dueño ni empresa', async () => {
  const a = await iniciar();
  assert.equal((await crear('', { correo: nuevoCorreo(), rol: 'vendedor' })).status, 401);
  assert.equal(
    (await crear(a.tokens.access_token, { correo: nuevoCorreo(), rol: 'dueno' })).status,
    400,
  );
  assert.equal(
    (
      await crear(a.tokens.access_token, {
        correo: nuevoCorreo(),
        rol: 'vendedor',
        empresa_id: a.cuenta.id,
      })
    ).status,
    400,
  );
});

test('vendedor, caja y contador no pueden invitar usuarios', async () => {
  const b = await iniciar();
  for (const rol of ['vendedor', 'caja_almacen', 'contador']) {
    await enEmpresa(b.cuenta.id, async () => {
      await cliente.query(
        'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1',
        [b.cuenta.membresia_id, rol],
      );
    });
    const r = await post('refresh', { refresh_token: b.tokens.refresh_token }, nativa);
    assert.equal(r.status, 200);
    b.tokens = await r.json();
    assert.equal(
      (await crear(b.tokens.access_token, { correo: nuevoCorreo(), rol: 'vendedor' })).status,
      403,
    );
  }
});

test('fallar cinco contraseñas al aceptar conserva el bloqueo de la cuenta compartido con login', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const token = await emitir(a.tokens.access_token, b.datos.correo);
  for (let i = 0; i < 5; i++) assert.equal((await aceptar(token)).status, 401);
  const fila = (
    await cliente.query(
      'SELECT intentos_fallidos,bloqueado_hasta>clock_timestamp() AS bloqueado FROM usuario WHERE id=$1',
      [b.cuenta.usuario_id],
    )
  ).rows[0];
  assert.deepEqual(fila, { intentos_fallidos: 5, bloqueado: true });
  assert.equal(
    (await post('login', { correo: b.datos.correo, password: b.datos.password }, nativa)).status,
    401,
  );
  assert.equal((await filasInvitacion(a.cuenta.id, b.datos.correo))[0]?.aceptada_en, null);
});
