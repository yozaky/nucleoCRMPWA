import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { bitacoraListaRespuestaSchema } from '../packages/shared/dist/index.js';

const nativa = { 'X-Client': 'native' };
async function iniciar() {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const respuesta = await post('login', { correo: datos.correo, password: datos.password }, nativa);
  assert.equal(respuesta.status, 200);
  return { datos, cuenta, tokens: await respuesta.json() };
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
/** @param {string} token @param {string} ruta @param {Record<string,string>} cabeceras */
function get(token, ruta = 'bitacora', cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
  });
}
/** @param {string} token @param {string} id @param {unknown} datos */
function editar(token, id, datos) {
  return fetch(`${origen.replace(/\/auth$/, '')}/usuarios/${id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  });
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

test('un cambio de rol guarda actor, entidad, antes/después e identificador de petición sin datos personales', async () => {
  const a = await iniciar();
  const b = await iniciar();
  let destino = '';
  await enEmpresa(a.cuenta.id, async () => {
    destino = (
      await cliente.query(
        "INSERT INTO membresia(empresa_id,usuario_id,rol_id,alcance_datos) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor'),'propios') RETURNING id",
        [a.cuenta.id, b.cuenta.usuario_id],
      )
    ).rows[0].id;
  });
  const respuesta = await editar(a.tokens.access_token, destino, {
    version: 1,
    rol: 'caja_almacen',
  });
  assert.equal(respuesta.status, 200);
  const eventos = (await filas(a.cuenta.id)).filter((e) => e.accion === 'cambio_rol');
  assert.equal(eventos.length, 1);
  const evento = eventos[0];
  assert.ok(evento);
  assert.equal(evento.usuario_id, a.cuenta.usuario_id);
  assert.equal(evento.creado_por, a.cuenta.membresia_id);
  assert.equal(evento.entidad_id, destino);
  assert.equal(evento.entidad_tipo, 'membresia');
  assert.equal(evento.cambios.antes.rol, 'vendedor');
  assert.equal(evento.cambios.despues.rol, 'caja_almacen');
  assert.equal(evento.cambios.despues.version, 2);
  assert.equal(evento.ip_truncada, '127.0.0.0/24');
  assert.equal(evento.request_id, respuesta.headers.get('x-request-id'));
  assert.ok(!JSON.stringify(eventos).includes(b.datos.correo));
  assert.equal((await filas(b.cuenta.id)).filter((e) => e.accion === 'cambio_rol').length, 0);
});

test('consultar cuenta y suscripción registra lecturas sin copiar los resultados ni cabeceras falsificadas', async () => {
  const a = await iniciar();
  const respuesta = await get(a.tokens.access_token, 'me', {
    'X-Forwarded-For': '198.51.100.187',
    'X-Request-Id': 'dato-personal',
    'X-Empresa-Id': 'ajena',
  });
  assert.equal(respuesta.status, 200);
  assert.equal((await get(a.tokens.access_token, 'empresa/suscripcion')).status, 200);
  const eventos = (await filas(a.cuenta.id)).filter((e) => e.accion === 'consultar');
  assert.deepEqual(
    eventos.map((e) => e.entidad_tipo),
    ['cuenta', 'suscripcion'],
  );
  assert.ok(eventos.every((e) => e.cambios === null && e.ip_truncada === '127.0.0.0/24'));
  assert.ok(!JSON.stringify(eventos).includes(a.datos.correo));
  assert.equal(eventos[0]?.request_id, respuesta.headers.get('x-request-id'));
});

test('GET bitácora solo entrega su empresa, respeta filtros y pagina ids bigint como texto', async () => {
  const a = await iniciar();
  const b = await iniciar();
  await get(a.tokens.access_token, 'me');
  await get(a.tokens.access_token, 'empresa/suscripcion');
  await get(b.tokens.access_token, 'me');
  const respuesta = await get(a.tokens.access_token, 'bitacora?limit=1&accion=consultar');
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  const primera = bitacoraListaRespuestaSchema.parse(await respuesta.json());
  assert.equal(primera.datos.length, 1);
  assert.ok(primera.siguiente_cursor);
  const segunda = bitacoraListaRespuestaSchema.parse(
    await (
      await get(
        a.tokens.access_token,
        `bitacora?limit=1&accion=consultar&cursor=${primera.siguiente_cursor}`,
      )
    ).json(),
  );
  assert.equal(segunda.datos.length, 1);
  assert.ok(BigInt(segunda.datos[0]?.id ?? '0') < BigInt(primera.datos[0]?.id ?? '0'));
  for (const fila of [...primera.datos, ...segunda.datos])
    assert.equal(fila.empresa_id, a.cuenta.id);
  const filtrada = bitacoraListaRespuestaSchema.parse(
    await (
      await get(
        a.tokens.access_token,
        `bitacora?entidad_tipo=cuenta&usuario_id=${a.cuenta.usuario_id}&desde=2020-01-01T00%3A00%3A00Z&hasta=2100-01-01T00%3A00%3A00Z`,
      )
    ).json(),
  );
  assert.equal(filtrada.datos.length, 1);
  assert.equal(filtrada.datos[0]?.entidad_tipo, 'cuenta');
  const ajena = bitacoraListaRespuestaSchema.parse(
    await (await get(a.tokens.access_token, `bitacora?usuario_id=${b.cuenta.usuario_id}`)).json(),
  );
  assert.deepEqual(ajena.datos, []);
  for (const consulta of [
    'limit=51',
    'empresa_id=ajena',
    'cursor=1e3',
    'desde=2026-10-16T00%3A00%3A00Z&hasta=2026-10-15T00%3A00%3A00Z',
  ])
    assert.equal((await get(a.tokens.access_token, `bitacora?${consulta}`)).status, 400);
});

test('solo dueño y contador pueden consultar la bitácora y no existen endpoints para editarla', async () => {
  const a = await iniciar();
  assert.equal((await get('')).status, 401);
  for (const rol of ['vendedor', 'caja_almacen', 'contador']) {
    await enEmpresa(a.cuenta.id, async () => {
      await cliente.query(
        'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2) WHERE id=$1',
        [a.cuenta.membresia_id, rol],
      );
    });
    const sesion = await (
      await post('login', { correo: a.datos.correo, password: a.datos.password }, nativa)
    ).json();
    assert.equal((await get(sesion.access_token)).status, rol === 'contador' ? 200 : 403);
    if (rol === 'contador') {
      for (const method of ['PATCH', 'DELETE', 'POST'])
        assert.equal(
          (
            await fetch(`${origen.replace(/\/auth$/, '')}/bitacora`, {
              method,
              headers: { Authorization: `Bearer ${sesion.access_token}` },
            })
          ).status,
          404,
        );
    }
  }
});

test('un conflicto o error de auditoría revierte el cambio de negocio y no registra un éxito', async () => {
  const a = await iniciar();
  const conflicto = await editar(a.tokens.access_token, a.cuenta.membresia_id, {
    version: 99,
    alcance_datos: 'todos',
  });
  assert.equal(conflicto.status, 409);
  assert.equal((await filas(a.cuenta.id)).filter((e) => e.entidad_tipo === 'membresia').length, 0);
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const modulo = await import(
    pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/bitacora.service.js')).href
  );
  const servicio = app.get(modulo.BitacoraService);
  const original = servicio.registrar;
  servicio.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    const respuesta = await editar(a.tokens.access_token, a.cuenta.membresia_id, {
      version: 1,
      alcance_datos: 'todos',
    });
    assert.equal(respuesta.status, 500);
  } finally {
    servicio.registrar = original;
  }
  await enEmpresa(a.cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT version FROM membresia WHERE id=$1', [a.cuenta.membresia_id]))
        .rows[0].version,
      1,
    );
  });
  assert.equal((await filas(a.cuenta.id)).filter((e) => e.entidad_tipo === 'membresia').length, 0);
});

test('suspender una membresía queda registrado sin almacenar perfil global ni revivir sesiones', async () => {
  const a = await iniciar();
  const b = await iniciar();
  let destino = '';
  await enEmpresa(a.cuenta.id, async () => {
    destino = (
      await cliente.query(
        "INSERT INTO membresia(empresa_id,usuario_id,rol_id) VALUES($1,$2,(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='vendedor')) RETURNING id",
        [a.cuenta.id, b.cuenta.usuario_id],
      )
    ).rows[0].id;
  });
  assert.equal(
    (await editar(a.tokens.access_token, destino, { version: 1, estado: 'suspendida' })).status,
    200,
  );
  const eventos = (await filas(a.cuenta.id)).filter((e) => e.entidad_id === destino);
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0]?.accion, 'actualizar');
  assert.equal(eventos[0]?.cambios.antes.estado, 'activa');
  assert.equal(eventos[0]?.cambios.despues.estado, 'suspendida');
  assert.ok(!JSON.stringify(eventos).includes(b.datos.nombre));
});

test('la bitácora es consultable con suscripción vencida y se rechaza al cancelar la suscripción', async () => {
  const a = await iniciar();
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      a.cuenta.id,
    ]);
  });
  assert.equal((await get(a.tokens.access_token)).status, 200);
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
      a.cuenta.id,
    ]);
  });
  assert.equal((await get(a.tokens.access_token)).status, 403);
});
