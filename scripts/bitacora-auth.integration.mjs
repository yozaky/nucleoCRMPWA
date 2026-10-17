import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  app,
  cliente,
  cuentaVerificada,
  empresaDelCorreo,
  entrada,
  post,
  correos,
  tokenDelCorreo,
  origen,
} from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import valores from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };

const nativa = { 'X-Client': 'native' };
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
/** @param {string} empresa */
async function filas(empresa) {
  /** @type {import('pg').QueryResultRow[]} */
  let datos = [];
  await enEmpresa(empresa, async () => {
    datos = (
      await cliente.query('SELECT * FROM bitacora_auditoria WHERE empresa_id=$1 ORDER BY id', [
        empresa,
      ])
    ).rows;
  });
  return datos;
}
async function iniciar() {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const login = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(login.status, 200);
  return { datos, cuenta, tokens: await login.json(), login };
}
async function servicioAuditoria() {
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const modulo = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js')).href
  );
  return app.get(modulo.BitacoraService);
}

test('registro, verificación y login registran identidad resuelta sin capturar correo, nombre ni secretos', async () => {
  const a = await iniciar();
  const eventos = await filas(a.cuenta.id);
  assert.deepEqual(
    eventos.map((e) => [e.accion, e.entidad_tipo]),
    [
      ['crear', 'empresa'],
      ['actualizar', 'verificacion_correo'],
      ['login', 'sesion'],
    ],
  );
  assert.ok(
    eventos.every(
      (e) =>
        e.usuario_id === a.cuenta.usuario_id &&
        e.creado_por === a.cuenta.membresia_id &&
        e.ip_truncada === '127.0.0.0/24' &&
        e.cambios === null,
    ),
  );
  assert.equal(eventos.at(-1)?.request_id, a.login.headers.get('x-request-id'));
  for (const secreto of [
    a.datos.correo,
    a.datos.nombre,
    a.datos.password,
    a.tokens.access_token,
    a.tokens.refresh_token,
  ])
    assert.ok(!JSON.stringify(eventos).includes(secreto));
});

test('un intento de acceso fallido queda confirmado con el contador antes del 401 y no contamina otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const rechazo = await post(
    'login',
    { correo: a.datos.correo, password: 'Otra contraseña sintética 999' },
    nativa,
  );
  assert.equal(rechazo.status, 401);
  const desconocido = await post(
    'login',
    { correo: `ausente-${randomUUID()}@ejemplo.invalid`, password: a.datos.password },
    nativa,
  );
  assert.equal(desconocido.status, 401);
  const eventos = (await filas(a.cuenta.id)).filter((e) => e.accion === 'login_fallido');
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0]?.creado_por, null);
  assert.equal(eventos[0]?.request_id, rechazo.headers.get('x-request-id'));
  assert.equal(
    (
      await cliente.query('SELECT intentos_fallidos FROM usuario WHERE id=$1', [
        a.cuenta.usuario_id,
      ])
    ).rows[0].intentos_fallidos,
    1,
  );
  assert.equal((await filas(b.cuenta.id)).filter((e) => e.accion === 'login_fallido').length, 0);
});

test('cerrar sesión y cerrar todos registran el negocio del refresh sin aceptar otro JWT o cabecera', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const cierre = await post(
    'logout',
    { refresh_token: a.tokens.refresh_token },
    { ...nativa, Authorization: `Bearer ${b.tokens.access_token}`, 'X-Empresa-Id': b.cuenta.id },
  );
  assert.equal(cierre.status, 200);
  const otra = await (
    await post('login', { correo: a.datos.correo, password: a.datos.password }, nativa)
  ).json();
  assert.equal(
    (await post('logout-todos', { refresh_token: otra.refresh_token }, nativa)).status,
    200,
  );
  const eventos = (await filas(a.cuenta.id)).filter(
    (e) => e.accion === 'actualizar' && ['sesion', 'sesiones'].includes(e.entidad_tipo),
  );
  assert.deepEqual(
    eventos.map((e) => e.entidad_tipo),
    ['sesion', 'sesiones'],
  );
  assert.equal((await filas(b.cuenta.id)).filter((e) => e.entidad_tipo === 'sesiones').length, 0);
});

test('cambiar de empresa registra acceso en el destino con la misma persona y otro identificador de sesión', async () => {
  const a = await iniciar();
  const b = await iniciar();
  let id = '';
  await enEmpresa(b.cuenta.id, async () => {
    id = (
      await cliente.query(
        "INSERT INTO membresia(empresa_id,usuario_id,rol_id) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor')) RETURNING id",
        [b.cuenta.id, a.cuenta.usuario_id],
      )
    ).rows[0].id;
  });
  assert.equal(
    (
      await post(
        'cambiar-empresa',
        { refresh_token: a.tokens.refresh_token, membresia_id: id },
        nativa,
      )
    ).status,
    200,
  );
  const eventos = (await filas(b.cuenta.id)).filter(
    (e) => e.accion === 'login' && e.usuario_id === a.cuenta.usuario_id,
  );
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0]?.creado_por, id);
  assert.equal((await filas(a.cuenta.id)).filter((e) => e.accion === 'login').length, 1);
});

test('restablecer contraseña guarda un evento en cada membresía comprobada sin registrar la credencial', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await enEmpresa(b.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO membresia(empresa_id,usuario_id,rol_id) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'))",
      [b.cuenta.id, a.cuenta.usuario_id],
    );
  });
  correos.length = 0;
  assert.equal((await post('olvide-password', { correo: a.datos.correo })).status, 202);
  const token = tokenDelCorreo();
  const password = 'Frase nueva de auditoría 94';
  const reset = await post('restablecer-password', { token, password });
  assert.equal(reset.status, 200);
  for (const empresa of [a.cuenta.id, b.cuenta.id]) {
    const eventos = (await filas(empresa)).filter((e) => e.entidad_tipo === 'credencial');
    assert.equal(eventos.length, 1);
    assert.equal(eventos[0]?.usuario_id, a.cuenta.usuario_id);
    assert.equal(eventos[0]?.request_id, reset.headers.get('x-request-id'));
    assert.ok(!JSON.stringify(eventos).includes(password));
    assert.ok(!JSON.stringify(eventos).includes(token));
  }
});

test('si falla auditoría al registrar no queda una cuenta ni se envía un enlace sin alta confirmada', async () => {
  const datos = entrada();
  const servicio = await servicioAuditoria();
  const original = servicio.registrarEnTransaccion;
  servicio.registrarEnTransaccion = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    assert.equal((await post('registro', datos)).status, 500);
  } finally {
    servicio.registrarEnTransaccion = original;
  }
  assert.equal(
    (await cliente.query('SELECT id FROM usuario WHERE correo=$1', [datos.correo])).rowCount,
    0,
  );
  assert.equal(correos.length, 0);
  assert.equal((await post('registro', datos)).status, 202);
});

test('si falla auditoría no se emite sesión ni se confirma un contador de acceso fallido', async () => {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const servicio = await servicioAuditoria();
  const original = servicio.registrarEnTransaccion;
  servicio.registrarEnTransaccion = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    for (const password of [datos.password, 'Una contraseña errónea sintética 13'])
      assert.equal((await post('login', { correo: datos.correo, password }, nativa)).status, 500);
  } finally {
    servicio.registrarEnTransaccion = original;
  }
  assert.equal(
    (await cliente.query('SELECT id FROM sesion WHERE usuario_id=$1', [cuenta.usuario_id]))
      .rowCount,
    0,
  );
  assert.equal(
    (await cliente.query('SELECT intentos_fallidos FROM usuario WHERE id=$1', [cuenta.usuario_id]))
      .rows[0].intentos_fallidos,
    0,
  );
});

test('si falla auditoría durante reset se revierten contraseña, revocaciones y consumo del enlace', async () => {
  const a = await iniciar();
  correos.length = 0;
  await post('olvide-password', { correo: a.datos.correo });
  const token = tokenDelCorreo();
  const servicio = await servicioAuditoria();
  const original = servicio.registrarEnTransaccion;
  servicio.registrarEnTransaccion = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  const nueva = 'Otra frase de auditoría 95';
  try {
    assert.equal((await post('restablecer-password', { token, password: nueva })).status, 500);
  } finally {
    servicio.registrarEnTransaccion = original;
  }
  assert.equal(
    (await post('refresh', { refresh_token: a.tokens.refresh_token }, nativa)).status,
    200,
  );
  assert.equal(
    (await post('login', { correo: a.datos.correo, password: a.datos.password }, nativa)).status,
    200,
  );
  assert.equal((await post('restablecer-password', { token, password: nueva })).status, 200);
  assert.equal((await filas(a.cuenta.id)).filter((e) => e.entidad_tipo === 'credencial').length, 1);
});

test('aceptar una invitación registra a la persona destinataria como actor dentro del alta atómica', async () => {
  const a = await iniciar();
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [a.cuenta.id],
    );
  });
  const correo = `invitacion-auditoria-${randomUUID()}@ejemplo.invalid`;
  correos.length = 0;
  assert.equal(
    (
      await fetch(`${origen.replace(/\/auth$/, '')}/invitaciones`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${a.tokens.access_token}`,
        },
        body: JSON.stringify({ correo, rol: 'vendedor' }),
      })
    ).status,
    202,
  );
  const token = tokenDelCorreo();
  const respuesta = await fetch(`${origen.replace(/\/auth$/, '')}/invitaciones/aceptar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token,
      nombre: 'Persona de auditoría',
      password: 'Frase del destinatario 96',
      acepta_terminos: true,
      terminos_version: valores.documentos.version,
      acepta_aviso_privacidad: true,
      aviso_privacidad_version: valores.documentos.version,
    }),
  });
  assert.equal(respuesta.status, 200);
  const eventos = (await filas(a.cuenta.id)).filter((e) => e.entidad_tipo === 'membresia');
  assert.equal(eventos.length, 1);
  const evento = eventos[0];
  assert.ok(evento);
  assert.equal(evento.accion, 'crear');
  assert.equal(evento.creado_por, evento.entidad_id);
  assert.notEqual(evento.usuario_id, a.cuenta.usuario_id);
  assert.equal(evento.cambios.antes, null);
  assert.equal(evento.cambios.despues.rol, 'vendedor');
  assert.equal(evento.request_id, respuesta.headers.get('x-request-id'));
  assert.ok(!JSON.stringify(eventos).includes(correo));
  assert.ok(!JSON.stringify(eventos).includes(token));
});
