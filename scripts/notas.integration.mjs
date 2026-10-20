import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  notaRespuestaSchema,
  notasListaRespuestaSchema,
  crearId,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');
/** @type {typeof import('../apps/api/src/clientes/cliente-relaciones.service.js')} */
const { ClienteRelacionesService } = requireApi('./dist/clientes/cliente-relaciones.service.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');

/** @template T @param {string} empresa @param {() => Promise<T>} accion @returns {Promise<T>} */
async function enEmpresa(empresa, accion) {
  await cliente.query('BEGIN');
  try {
    await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    const resultado = await accion();
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  }
}

/** @param {'dueno'|'vendedor'|'contador'|'caja_almacen'} rol */
async function iniciar(rol = 'dueno') {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  await enEmpresa(cuenta.id, async () => {
    if (rol === 'contador')
      await cliente.query(
        "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='negocio') WHERE empresa_id=$1",
        [cuenta.id],
      );
    await cliente.query(
      'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave=$2),alcance_datos=$3 WHERE id=$1',
      [cuenta.membresia_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
    );
  });
  const respuesta = await post(
    'login',
    { correo: datos.correo, password: datos.password },
    { 'X-Client': 'native' },
  );
  assert.equal(respuesta.status, 200);
  const tokens = authAccesoRespuestaSchema.parse(await respuesta.json());
  return { cuenta, token: tokens.access_token };
}

/** @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo @param {string} ruta @param {string} token @param {unknown} cuerpo @param {Record<string,string>} cabeceras */
function pedir(metodo, ruta, token = '', cuerpo = undefined, cabeceras = {}) {
  return fetch(`${origen.replace(/\/auth$/, '')}/${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...cabeceras,
    },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
}
/** @param {string} padre @param {string} id */
function ruta(padre, id = '') {
  return `clientes/${padre}/notas${id ? `/${id}` : ''}`;
}
/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  assert.equal((await respuesta.json()).code, codigo);
}
/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {boolean} propio */
async function padre(principal, propio = true) {
  return enEmpresa(principal.cuenta.id, async () => {
    const respuesta = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético',$2) RETURNING id::text",
      [principal.cuenta.id, propio ? principal.cuenta.membresia_id : null],
    );
    return /** @type {string} */ (respuesta.rows[0].id);
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {string} cliente_id */
async function sembrar(principal, cliente_id) {
  return enEmpresa(principal.cuenta.id, async () => {
    const fila = await cliente.query(
      "INSERT INTO nota(empresa_id,cliente_id,autor_id,contenido) VALUES($1,$2,$3,'Nota privada sintética') RETURNING id::text",
      [principal.cuenta.id, cliente_id, principal.cuenta.membresia_id],
    );
    return /** @type {string} */ (fila.rows[0].id);
  });
}
/** @param {string} token @param {string} cliente_id @param {Record<string,unknown>} datos */
async function crear(token, cliente_id, datos = {}) {
  const respuesta = await pedir('POST', ruta(cliente_id), token, {
    contenido: 'Nota sintética',
    fijada: false,
    ...datos,
  });
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return notaRespuestaSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} cliente_id @param {string} id */
async function detalle(token, cliente_id, id) {
  const respuesta = await pedir('GET', ruta(cliente_id, id), token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return notaRespuestaSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} cliente_id @param {string} consulta */
async function listar(token, cliente_id, consulta = '') {
  const respuesta = await pedir('GET', `${ruta(cliente_id)}${consulta}`, token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return notasListaRespuestaSchema.parse(await respuesta.json());
}
/** @param {string} cliente_id @param {string} id */
function operaciones(cliente_id, id) {
  return /** @type {const} */ ([
    ['GET', ruta(cliente_id), undefined],
    ['GET', ruta(cliente_id, id), undefined],
    ['POST', ruta(cliente_id), { contenido: 'No guardar', fijada: false }],
    ['PATCH', ruta(cliente_id, id), { version: 1, contenido: 'No guardar' }],
    ['DELETE', ruta(cliente_id, id), { version: 1 }],
  ]);
}

test('notas básicas en Gratis: CRUD, autor de sesión, fijada y baja lógica sin metadatos privados', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const n = await crear(p.token, c, { contenido: '  Acordamos llamar mañana  ' });
  assert.equal(n.contenido, 'Acordamos llamar mañana');
  assert.equal(n.autor_id, p.cuenta.membresia_id);
  assert.equal(n.creado_por, p.cuenta.membresia_id);
  assert.equal(n.oportunidad_id, null);
  assert.equal(n.version, 1);
  assert.deepEqual(await detalle(p.token, c, n.id), n);
  const editada = await pedir('PATCH', ruta(c, n.id), p.token, {
    version: 1,
    fijada: true,
    contenido: 'Revisar propuesta',
  });
  assert.equal(editada.status, 200);
  const nueva = notaRespuestaSchema.parse(await editada.json());
  assert.equal(nueva.version, 2);
  assert.equal(nueva.fijada, true);
  assert.equal(nueva.autor_id, n.autor_id);
  const eliminada = await pedir('DELETE', ruta(c, n.id), p.token, { version: 2 });
  assert.equal(eliminada.status, 200);
  const retirada = notaRespuestaSchema.parse(await eliminada.json());
  assert.equal(retirada.version, 3);
  assert.ok(retirada.eliminado_en);
  await error(await pedir('GET', ruta(c, n.id), p.token), 404, 'NO_ENCONTRADO');
  assert.equal((await listar(p.token, c)).datos.length, 0);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM nota WHERE id=$1', [n.id])).rowCount, 1);
    const eventos = await cliente.query(
      "SELECT accion,cambios FROM bitacora_auditoria WHERE entidad_tipo='nota' AND entidad_id=$1 ORDER BY id",
      [n.id],
    );
    assert.deepEqual(
      eventos.rows.map((e) => e.accion),
      ['crear', 'actualizar', 'eliminar'],
    );
    assert.ok(!JSON.stringify(eventos.rows).includes('Acordamos'));
    assert.ok(!JSON.stringify(eventos.rows).includes('propuesta'));
  });
});

test('notas: paginación y búsqueda literal sin acentos no filtran notas de otro cliente', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const otro = await padre(p);
  const a = await crear(p.token, c, { contenido: 'Llamada con José 100%' });
  const b = await crear(p.token, c, { contenido: 'Propuesta _pendiente_' });
  await crear(p.token, otro, { contenido: 'Llamada con José 100%' });
  const primera = await listar(p.token, c, '?limit=1');
  assert.equal(primera.datos.length, 1);
  assert.ok(primera.siguiente_cursor);
  const segunda = await listar(p.token, c, `?limit=1&cursor=${primera.siguiente_cursor}`);
  assert.equal(segunda.datos.length, 1);
  assert.equal(segunda.siguiente_cursor, null);
  assert.deepEqual(
    new Set([...primera.datos, ...segunda.datos].map((n) => n.id)),
    new Set([a.id, b.id]),
  );
  for (const q of ['jose', '100%'])
    assert.deepEqual(
      (await listar(p.token, c, `?q=${encodeURIComponent(q)}`)).datos.map((n) => n.id),
      [a.id],
    );
  assert.deepEqual(
    (await listar(p.token, c, '?q=_pendiente_')).datos.map((n) => n.id),
    [b.id],
  );
});

test('notas: dos empresas y otro cliente de la misma empresa no pueden usar referencias cruzadas', async () => {
  const a = await iniciar();
  const ca = await padre(a);
  const n = await crear(a.token, ca);
  const otro = await padre(a);
  const b = await iniciar();
  const cb = await padre(b);
  for (const [metodo, direccion, cuerpo] of operaciones(ca, n.id))
    await error(await pedir(metodo, direccion, b.token, cuerpo), 404, 'NO_ENCONTRADO');
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE'])) {
    const cuerpo =
      metodo === 'GET'
        ? undefined
        : { version: 1, ...(metodo === 'PATCH' ? { contenido: 'No guardar' } : {}) };
    await error(await pedir(metodo, ruta(otro, n.id), a.token, cuerpo), 404, 'NO_ENCONTRADO');
    await error(await pedir(metodo, ruta(cb, n.id), b.token, cuerpo), 404, 'NO_ENCONTRADO');
  }
  assert.deepEqual(await detalle(a.token, ca, n.id), n);
});

for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'contador', 'caja_almacen']))
  test(`notas: permisos de ${rol}`, async () => {
    const p = await iniciar(rol);
    const c = await padre(p);
    const id = await sembrar(p, c);
    for (const [metodo, direccion, cuerpo] of operaciones(c, id)) {
      const cuerpoActual =
        metodo === 'DELETE' && (rol === 'dueno' || rol === 'vendedor') ? { version: 2 } : cuerpo;
      const r = await pedir(metodo, direccion, p.token, cuerpoActual);
      if (rol === 'caja_almacen' || (rol === 'contador' && metodo !== 'GET'))
        await error(r, 403, 'SIN_PERMISO');
      else assert.equal(r.status, metodo === 'POST' ? 201 : 200);
    }
  });

test('notas: vendedor propios respeta reasignación y no modifica notas fuera de alcance', async () => {
  const p = await iniciar('vendedor');
  const c = await padre(p);
  const n = await crear(p.token, c);
  const ajeno = await padre(p, false);
  const id = await sembrar(p, ajeno);
  for (const [metodo, direccion, cuerpo] of operaciones(ajeno, id))
    await error(await pedir(metodo, direccion, p.token, cuerpo), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [c]),
  );
  for (const [metodo, direccion, cuerpo] of operaciones(c, n.id))
    await error(await pedir(metodo, direccion, p.token, cuerpo), 404, 'NO_ENCONTRADO');
});

for (const estado of ['eliminado_en', 'bloqueado_en', 'anonimizado_en'])
  test(`notas: el cliente con ${estado} no permite lecturas o escrituras`, async () => {
    const p = await iniciar();
    const c = await padre(p);
    const n = await crear(p.token, c);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${estado}=now() WHERE id=$1`, [c]),
    );
    for (const [metodo, direccion, cuerpo] of operaciones(c, n.id))
      await error(await pedir(metodo, direccion, p.token, cuerpo), 404, 'NO_ENCONTRADO');
  });

test('notas: conflicto de versión y una sola edición concurrente confirmada', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const n = await crear(p.token, c);
  const respuestas = await Promise.all(
    ['Primera', 'Segunda'].map((contenido) =>
      pedir('PATCH', ruta(c, n.id), p.token, { version: 1, contenido }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  await error(
    await pedir('DELETE', ruta(c, n.id), p.token, { version: 1 }),
    409,
    'VERSION_CONFLICT',
  );
  assert.equal((await detalle(p.token, c, n.id)).version, 2);
});

test('notas: entradas inválidas y campos internos se rechazan antes de cambiar datos', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const n = await crear(p.token, c);
  for (const datos of [
    { contenido: '', fijada: false },
    { contenido: '   ', fijada: false },
    { contenido: 'x'.repeat(10001), fijada: false },
    { contenido: 'Nota', fijada: 'false' },
    ...['empresa_id', 'cliente_id', 'autor_id', 'creado_por', 'id', 'versiones_campos'].map(
      (campo) => ({ contenido: 'Nota', fijada: false, [campo]: crearId() }),
    ),
  ])
    await error(await pedir('POST', ruta(c), p.token, datos), 400, 'VALIDACION');
  for (const datos of [
    { version: 1 },
    { contenido: 'Nota' },
    { version: 0, contenido: 'Nota' },
    { version: 1, cliente_id: crearId() },
    { version: 1, autor_id: crearId() },
  ])
    await error(await pedir('PATCH', ruta(c, n.id), p.token, datos), 400, 'VALIDACION');
  for (const consulta of ['?limit=51', '?cursor=texto', `?empresa_id=${p.cuenta.id}`])
    await error(await pedir('GET', ruta(c) + consulta, p.token), 400, 'VALIDACION');
  await error(await pedir('DELETE', ruta(c, n.id), p.token, {}), 400, 'VALIDACION');
  await error(await pedir('GET', ruta('texto'), p.token), 400, 'VALIDACION');
  assert.deepEqual(await detalle(p.token, c, n.id), n);
});

test('notas: falla de auditoría revierte altas, ediciones y bajas', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const n = await crear(p.token, c);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Falla sintética de auditoría.');
  };
  try {
    for (const [metodo, direccion, cuerpo] of operaciones(c, n.id).filter((o) => o[0] !== 'GET'))
      assert.equal((await pedir(metodo, direccion, p.token, cuerpo)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await detalle(p.token, c, n.id), n);
  assert.equal((await listar(p.token, c)).datos.length, 1);
});

test('notas: suscripción vencida permite consultar y rechaza todos los cambios', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const n = await crear(p.token, c);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await listar(p.token, c)).datos.length, 1);
  for (const [metodo, direccion, cuerpo] of operaciones(c, n.id).filter((o) => o[0] !== 'GET'))
    await error(await pedir(metodo, direccion, p.token, cuerpo), 403, 'SIN_PERMISO');
});

test('notas: oportunidad exige CRM avanzado y referencia vigente del mismo cliente', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const otro = await padre(p);
  const id = await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO oportunidad(empresa_id,cliente_id,etapa_id,titulo,responsable_id) SELECT $1,$2,id,'Venta sintética',$3 FROM pipeline_etapa WHERE empresa_id=$1 LIMIT 1 RETURNING id",
      [p.cuenta.id, c, p.cuenta.membresia_id],
    );
    return r.rows[0].id;
  });
  await error(
    await pedir('POST', ruta(c), p.token, { contenido: 'Nota', fijada: false, oportunidad_id: id }),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const n = await crear(p.token, c, { oportunidad_id: id });
  assert.equal(n.oportunidad_id, id);
  await error(
    await pedir('POST', ruta(otro), p.token, {
      contenido: 'Nota',
      fijada: false,
      oportunidad_id: id,
    }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('PATCH', ruta(c, n.id), p.token, { version: 1, oportunidad_id: crearId() }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE oportunidad SET eliminado_en=now() WHERE id=$1', [id]),
  );
  await error(
    await pedir('POST', ruta(c), p.token, { contenido: 'Nota', fijada: false, oportunidad_id: id }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='gratis') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  assert.equal((await detalle(p.token, c, n.id)).oportunidad_id, id);
  const r = await pedir('PATCH', ruta(c, n.id), p.token, {
    version: 1,
    contenido: 'Nota conservada al bajar de plan',
    oportunidad_id: null,
  });
  assert.equal(r.status, 200);
  assert.equal((await detalle(p.token, c, n.id)).oportunidad_id, null);
});

test('notas: vendedor con clientes todos conserva alcance propio de oportunidades', async () => {
  const p = await iniciar('vendedor');
  const c = await padre(p);
  const id = await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    );
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]);
    return (
      await cliente.query(
        "INSERT INTO oportunidad(empresa_id,cliente_id,etapa_id,titulo) SELECT $1,$2,id,'Ajena sintética' FROM pipeline_etapa WHERE empresa_id=$1 LIMIT 1 RETURNING id",
        [p.cuenta.id, c],
      )
    ).rows[0].id;
  });
  await error(
    await pedir('POST', ruta(c), p.token, { contenido: 'Nota', fijada: false, oportunidad_id: id }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE oportunidad SET responsable_id=$1 WHERE id=$2', [
      p.cuenta.membresia_id,
      id,
    ]),
  );
  assert.equal((await crear(p.token, c, { oportunidad_id: id })).oportunidad_id, id);
});

test('notas: las cinco rutas exigen autenticación', async () => {
  for (const [metodo, direccion, cuerpo] of operaciones(crearId(), crearId()))
    await error(await pedir(metodo, direccion, '', cuerpo), 401, 'NO_AUTENTICADO');
});

test('retirar la capacidad CRM bloquea todas las rutas de notas', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id);
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1",
      [principal.cuenta.id],
    ),
  );
  for (const [metodo, direccion, cuerpo] of operaciones(cliente_id, fila.id))
    await error(
      await pedir(metodo, direccion, principal.token, cuerpo),
      403,
      'CAPACIDAD_NO_DISPONIBLE',
    );
});

/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {() => Promise<Response>} solicitar @param {() => Promise<unknown>} cambiar */
async function esperandoCupo(principal, solicitar, cambiar) {
  const limites = app.get(LimitesService);
  const original = limites.bloquearEmpresa;
  let avisar = () => {};
  const llegada = new Promise((resolver) => {
    avisar = () => resolver(true);
  });
  limites.bloquearEmpresa = () => {
    avisar();
    return original.call(limites);
  };
  let abierta = true;
  let reloj;
  await cliente.query('BEGIN');
  await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [principal.cuenta.id]);
  await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
    `nucleo:cupos:${principal.cuenta.id}`,
  ]);
  const solicitud = solicitar();
  try {
    assert.equal(
      await Promise.race([
        llegada,
        new Promise((resolver) => {
          reloj = setTimeout(() => resolver(false), 3000);
        }),
      ]),
      true,
    );
    await cambiar();
    await cliente.query('COMMIT');
    abierta = false;
    return await solicitud;
  } finally {
    clearTimeout(reloj);
    if (abierta) await cliente.query('ROLLBACK');
    limites.bloquearEmpresa = original;
    await solicitud;
  }
}

for (const cambio of ['baja', 'reasignacion'])
  test(`un alta que espera el cupo revalida la ${cambio} del padre antes de guardar`, async () => {
    const principal = await iniciar('vendedor');
    const cliente_id = await padre(principal);
    const respuesta = await esperandoCupo(
      principal,
      () =>
        pedir('POST', ruta(cliente_id), principal.token, {
          contenido: 'No guardar',
          fijada: false,
        }),
      () =>
        cliente.query(
          cambio === 'baja'
            ? 'UPDATE cliente SET eliminado_en=now() WHERE id=$1'
            : 'UPDATE cliente SET responsable_id=NULL WHERE id=$1',
          [cliente_id],
        ),
    );
    await error(respuesta, 404, 'NO_ENCONTRADO');
    await enEmpresa(principal.cuenta.id, async () => {
      assert.equal(
        (
          await cliente.query('SELECT count(*)::int AS cantidad FROM nota WHERE cliente_id=$1', [
            cliente_id,
          ])
        ).rows[0].cantidad,
        0,
      );
    });
  });

test('una suspensión durante la espera se revalida antes de guardar relaciones', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const respuesta = await esperandoCupo(
    principal,
    () =>
      pedir('POST', ruta(cliente_id), principal.token, {
        contenido: 'No guardar',
        fijada: false,
      }),
    () =>
      cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
        principal.cuenta.membresia_id,
      ]),
  );
  await error(respuesta, 401, 'NO_AUTENTICADO');
});

test('la lectura mantiene el padre vigente hasta recuperar las notas y coordina la baja concurrente', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id);
  const relaciones = app.get(ClienteRelacionesService);
  const original = relaciones.autorizarConsulta;
  for (const direccion of [ruta(cliente_id), ruta(cliente_id, fila.id)]) {
    let avisar = () => {};
    let continuar = () => {};
    const llegada = new Promise((resolver) => {
      avisar = () => resolver(true);
    });
    const liberada = new Promise((resolver) => {
      continuar = () => resolver(true);
    });
    relaciones.autorizarConsulta = async (id) => {
      await original.call(relaciones, id);
      avisar();
      await liberada;
    };
    const lectura = pedir('GET', direccion, principal.token);
    let reloj;
    try {
      assert.equal(
        await Promise.race([
          llegada,
          new Promise((resolver) => {
            reloj = setTimeout(() => resolver(false), 3000);
          }),
        ]),
        true,
      );
      await cliente.query('BEGIN');
      try {
        await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [principal.cuenta.id]);
        await assert.rejects(
          cliente.query('SELECT id FROM cliente WHERE id=$1 FOR UPDATE NOWAIT', [cliente_id]),
          { code: '55P03' },
        );
      } finally {
        await cliente.query('ROLLBACK');
      }
    } finally {
      clearTimeout(reloj);
      continuar();
      relaciones.autorizarConsulta = original;
      assert.equal((await lectura).status, 200);
    }
  }
  assert.equal(
    (await pedir('DELETE', `clientes/${cliente_id}`, principal.token, { version: 1 })).status,
    200,
  );
  await error(await pedir('GET', ruta(cliente_id), principal.token), 404, 'NO_ENCONTRADO');
});

test('OpenAPI documenta las rutas autenticadas sin aceptar el padre en el cuerpo ni exponer metadatos internos', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [direccion, metodos] of /** @type {const} */ ([
    ['/api/v1/clientes/{cliente_id}/notas', ['get', 'post']],
    ['/api/v1/clientes/{cliente_id}/notas/{id}', ['get', 'patch', 'delete']],
  ]))
    for (const metodo of metodos) {
      const operacion = documento.paths[direccion]?.[metodo];
      assert.ok(operacion);
      assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
      assert.ok(operacion.responses?.[metodo === 'post' ? '201' : '200']);
      if (operacion.requestBody && 'content' in operacion.requestBody) {
        const referencia = operacion.requestBody.content['application/json']?.schema;
        assert.ok(referencia && '$ref' in referencia);
        const nombre = referencia.$ref.split('/').at(-1);
        assert.ok(nombre);
        const esquema = documento.components?.schemas?.[nombre];
        assert.ok(esquema && 'properties' in esquema);
        assert.equal(esquema.additionalProperties, false);
        assert.equal(esquema.properties?.['cliente_id'], undefined);
        assert.equal(esquema.properties?.['empresa_id'], undefined);
        assert.equal(esquema.properties?.['versiones_campos'], undefined);
        if (metodo !== 'post') assert.ok(esquema.required?.includes('version'));
      }
    }
  const parametros = documento.paths['/api/v1/clientes/{cliente_id}/notas']?.get?.parameters;
  for (const nombre of ['cliente_id', 'limit', 'cursor', 'q'])
    assert.ok(parametros?.some((p) => 'name' in p && p.name === nombre));
});
