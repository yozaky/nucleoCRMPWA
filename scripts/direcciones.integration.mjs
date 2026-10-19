import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  direccionSchema,
  direccionesListaRespuestaSchema,
  crearId,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');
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
  return { cuenta, token: authAccesoRespuestaSchema.parse(await respuesta.json()).access_token };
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
  return `clientes/${padre}/direcciones${id ? `/${id}` : ''}`;
}
/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  assert.equal((await respuesta.json()).code, codigo);
}
/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {boolean} propio */
async function padre(principal, propio = true) {
  return enEmpresa(principal.cuenta.id, async () => {
    const fila = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético',$2) RETURNING id::text",
      [principal.cuenta.id, propio ? principal.cuenta.membresia_id : null],
    );
    return /** @type {string} */ (fila.rows[0].id);
  });
}
/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {string} cliente_id */
async function sembrar(principal, cliente_id) {
  return enEmpresa(principal.cuenta.id, async () => {
    const fila = await cliente.query(
      "INSERT INTO direccion(empresa_id,cliente_id,tipo,calle,cp) VALUES($1,$2,'entrega','Calle privada sintética','01234') RETURNING id::text",
      [principal.cuenta.id, cliente_id],
    );
    return /** @type {string} */ (fila.rows[0].id);
  });
}
/** @param {string} token @param {string} cliente_id @param {Record<string,unknown>} datos */
async function crear(token, cliente_id, datos = {}) {
  const respuesta = await pedir('POST', ruta(cliente_id), token, {
    tipo: 'entrega',
    calle: 'Calle sintética',
    ...datos,
  });
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return direccionSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} cliente_id @param {string} id */
async function detalle(token, cliente_id, id) {
  const respuesta = await pedir('GET', ruta(cliente_id, id), token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return direccionSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} cliente_id @param {string} consulta */
async function listar(token, cliente_id, consulta = '') {
  const respuesta = await pedir('GET', `${ruta(cliente_id)}${consulta}`, token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return direccionesListaRespuestaSchema.parse(await respuesta.json());
}
/** @param {string} cliente_id @param {string} id */
function operaciones(cliente_id, id) {
  return /** @type {const} */ ([
    ['GET', ruta(cliente_id), undefined],
    ['GET', ruta(cliente_id, id), undefined],
    ['POST', ruta(cliente_id), { tipo: 'entrega', calle: 'No guardar' }],
    ['PATCH', ruta(cliente_id, id), { version: 1, calle: 'No guardar' }],
    ['DELETE', ruta(cliente_id, id), { version: 1 }],
  ]);
}

test('CRUD conserva ceros iniciales, números de domicilio textuales, autoría y baja con historia', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id, {
    tipo: 'fiscal',
    calle: ' Calle sintética ',
    num_exterior: 'S/N',
    num_interior: '01-A',
    colonia: ' Colonia sintética ',
    municipio: 'Municipio sintético',
    estado: 'Estado sintético',
    cp: '01234',
    referencias: 'Frente al local sintético',
  });
  assert.equal(fila.calle, 'Calle sintética');
  assert.equal(fila.colonia, 'Colonia sintética');
  assert.equal(fila.num_exterior, 'S/N');
  assert.equal(fila.num_interior, '01-A');
  assert.equal(fila.cp, '01234');
  assert.equal(fila.creado_por, principal.cuenta.membresia_id);
  assert.equal(fila.actualizado_por, principal.cuenta.membresia_id);
  assert.equal(fila.empresa_id, principal.cuenta.id);
  assert.equal(fila.cliente_id, cliente_id);
  assert.equal(fila.version, 1);
  assert.deepEqual(await detalle(principal.token, cliente_id, fila.id), fila);
  const otra = await crear(principal.token, cliente_id, { tipo: 'fiscal' });
  for (const campo of /** @type {const} */ ([
    'num_exterior',
    'num_interior',
    'colonia',
    'municipio',
    'estado',
    'cp',
    'referencias',
  ]))
    assert.equal(otra[campo], null);
  const cambio = await pedir('PATCH', ruta(cliente_id, fila.id), principal.token, {
    version: 1,
    tipo: 'entrega',
    cp: null,
    num_interior: null,
    referencias: null,
  });
  assert.equal(cambio.status, 200);
  assert.equal(cambio.headers.get('cache-control'), 'no-store');
  const editada = direccionSchema.parse(await cambio.json());
  assert.equal(editada.version, 2);
  assert.equal(editada.tipo, 'entrega');
  assert.equal(editada.cp, null);
  assert.equal(editada.num_interior, null);
  assert.equal(editada.referencias, null);
  assert.equal(editada.num_exterior, 'S/N');
  const baja = await pedir('DELETE', ruta(cliente_id, fila.id), principal.token, { version: 2 });
  assert.equal(baja.status, 200);
  assert.equal(baja.headers.get('cache-control'), 'no-store');
  const retirada = direccionSchema.parse(await baja.json());
  assert.equal(retirada.version, 3);
  assert.ok(retirada.eliminado_en);
  for (const [metodo, direccion, cuerpo] of operaciones(cliente_id, fila.id).filter(
    (o) => o[1] === ruta(cliente_id, fila.id),
  ))
    await error(await pedir(metodo, direccion, principal.token, cuerpo), 404, 'NO_ENCONTRADO');
  assert.deepEqual(
    (await listar(principal.token, cliente_id)).datos.map((f) => f.id),
    [otra.id],
  );
  await enEmpresa(principal.cuenta.id, async () => {
    const eventos = await cliente.query(
      "SELECT accion,cambios FROM bitacora_auditoria WHERE entidad_tipo='direccion' AND entidad_id=$1 ORDER BY id",
      [fila.id],
    );
    assert.deepEqual(
      eventos.rows.map((f) => f.accion),
      ['crear', 'actualizar', 'eliminar'],
    );
    assert.ok(eventos.rows.every((f) => f.cambios === null));
    const historica = await cliente.query(
      'SELECT version,versiones_campos FROM direccion WHERE id=$1',
      [fila.id],
    );
    assert.equal(historica.rows[0].version, 3);
    assert.equal(historica.rows[0].versiones_campos.tipo, 2);
    assert.equal(historica.rows[0].versiones_campos.calle, 1);
  });
});

test('pagina hasta cincuenta sin repetir y combina tipo con búsqueda literal sin acentos', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const otro = await padre(principal);
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query(
      "INSERT INTO direccion(empresa_id,cliente_id,tipo,calle) SELECT $1,$2,CASE WHEN n%2=0 THEN 'fiscal' ELSE 'entrega' END,'Calle '||n FROM generate_series(1,52)n",
      [principal.cuenta.id, cliente_id],
    ),
  );
  await crear(principal.token, otro);
  const inicial = await listar(principal.token, cliente_id);
  assert.equal(inicial.datos.length, 50);
  assert.ok(inicial.siguiente_cursor);
  const final = await listar(principal.token, cliente_id, `?cursor=${inicial.siguiente_cursor}`);
  assert.equal(final.datos.length, 2);
  assert.equal(final.siguiente_cursor, null);
  assert.equal(new Set([...inicial.datos, ...final.datos].map((f) => f.id)).size, 52);
  assert.equal((await listar(principal.token, cliente_id, '?tipo=fiscal')).datos.length, 26);
  const jose = await crear(principal.token, cliente_id, {
    tipo: 'fiscal',
    calle: 'José sintético',
    cp: '01234',
    municipio: 'Mérida sintética',
    referencias: 'Referencia única',
  });
  for (const q of ['jose', 'JOSÉ', '01234', 'merida', 'referencia unica'])
    assert.deepEqual(
      (
        await listar(principal.token, cliente_id, `?tipo=fiscal&q=${encodeURIComponent(q)}`)
      ).datos.map((f) => f.id),
      [jose.id],
    );
  assert.equal((await listar(principal.token, cliente_id, '?tipo=entrega&q=jose')).datos.length, 0);
  for (const q of ['%', '_', "' OR 1=1 --"])
    assert.equal(
      (await listar(principal.token, cliente_id, `?q=${encodeURIComponent(q)}`)).datos.length,
      0,
    );
});

test('cada ruta aísla empresas y no permite consultar o modificar direcciones bajo otro padre', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const pa = await padre(a);
  const pb = await padre(b);
  const propia = await crear(a.token, pa);
  const ajena = await crear(b.token, pb);
  const otro = await padre(a);
  for (const [metodo, direccion, cuerpo] of operaciones(pb, ajena.id))
    await error(await pedir(metodo, direccion, a.token, cuerpo), 404, 'NO_ENCONTRADO');
  for (const id of [ajena.id, propia.id])
    for (const [metodo, direccion, cuerpo] of operaciones(otro, id).filter(
      (o) => o[1] === ruta(otro, id),
    ))
      await error(await pedir(metodo, direccion, a.token, cuerpo), 404, 'NO_ENCONTRADO');
  const respuesta = await pedir('GET', ruta(pa), a.token, undefined, {
    'X-Empresa-Id': b.cuenta.id,
  });
  assert.equal(respuesta.status, 200);
  assert.deepEqual(
    direccionesListaRespuestaSchema.parse(await respuesta.json()).datos.map((f) => f.id),
    [propia.id],
  );
  assert.equal((await detalle(b.token, pb, ajena.id)).version, 1);
});

test('el vendedor hereda el alcance vigente del cliente y no lo amplía con filtros ni referencias', async () => {
  const principal = await iniciar('vendedor');
  const propio = await padre(principal);
  const ajeno = await padre(principal, false);
  const fila = await crear(principal.token, propio);
  const ajena = await sembrar(principal, ajeno);
  assert.equal((await listar(principal.token, propio)).datos.length, 1);
  for (const [metodo, direccion, cuerpo] of operaciones(ajeno, ajena))
    await error(await pedir(metodo, direccion, principal.token, cuerpo), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('GET', `${ruta(ajeno)}?tipo=entrega&q=01234`, principal.token),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('PATCH', ruta(propio, fila.id), principal.token, {
      version: 1,
      cliente_id: ajeno,
      calle: 'No guardar',
    }),
    400,
    'VALIDACION',
  );
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      principal.cuenta.membresia_id,
    ]),
  );
  assert.equal((await detalle(principal.token, ajeno, ajena)).id, ajena);
  assert.equal(
    (
      await pedir('PATCH', ruta(ajeno, ajena), principal.token, {
        version: 1,
        calle: 'Cambio permitido',
      })
    ).status,
    200,
  );
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='propios' WHERE id=$1", [
      principal.cuenta.membresia_id,
    ]),
  );
  await error(await pedir('GET', ruta(ajeno, ajena), principal.token), 404, 'NO_ENCONTRADO');
});

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`${rol} conserva su alcance de consulta y no puede escribir direcciones`, async () => {
    const principal = await iniciar(rol);
    const cliente_id = await padre(principal);
    const id = await sembrar(principal, cliente_id);
    for (const [metodo, direccion, cuerpo] of operaciones(cliente_id, id)) {
      if (rol === 'contador' && metodo === 'GET') {
        const respuesta = await pedir(metodo, direccion, principal.token);
        assert.equal(respuesta.status, 200);
        const datos = await respuesta.json();
        if (direccion === ruta(cliente_id)) direccionesListaRespuestaSchema.parse(datos);
        else direccionSchema.parse(datos);
      } else
        await error(await pedir(metodo, direccion, principal.token, cuerpo), 403, 'SIN_PERMISO');
    }
  });

for (const estado of ['eliminado_en', 'bloqueado_en', 'anonimizado_en'])
  test(`un padre con ${estado} queda fuera de todas las rutas sin borrar direcciones históricas`, async () => {
    const principal = await iniciar();
    const cliente_id = await padre(principal);
    const fila = await crear(principal.token, cliente_id);
    await enEmpresa(principal.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${estado}=now() WHERE id=$1`, [cliente_id]),
    );
    for (const [metodo, direccion, cuerpo] of operaciones(cliente_id, fila.id))
      await error(await pedir(metodo, direccion, principal.token, cuerpo), 404, 'NO_ENCONTRADO');
    await enEmpresa(principal.cuenta.id, async () => {
      const historica = await cliente.query(
        'SELECT version,eliminado_en FROM direccion WHERE id=$1',
        [fila.id],
      );
      assert.equal(historica.rows[0].version, 1);
      assert.equal(historica.rows[0].eliminado_en, null);
    });
  });

test('un padre inexistente se rechaza en todas las rutas sin revelar otras direcciones', async () => {
  const principal = await iniciar();
  for (const [metodo, direccion, cuerpo] of operaciones(crearId(), crearId()))
    await error(await pedir(metodo, direccion, principal.token, cuerpo), 404, 'NO_ENCONTRADO');
});

test('PATCH y DELETE rechazan versiones obsoletas y solo una edición concurrente se confirma', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id, { cp: '01234' });
  const respuestas = await Promise.all(
    ['Primera calle', 'Segunda calle'].map((calle) =>
      pedir('PATCH', ruta(cliente_id, fila.id), principal.token, { version: 1, calle }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
    await error(
      await pedir(metodo, ruta(cliente_id, fila.id), principal.token, {
        version: 1,
        ...(metodo === 'PATCH' ? { cp: '00001' } : {}),
      }),
      409,
      'VERSION_CONFLICT',
    );
  const actual = await detalle(principal.token, cliente_id, fila.id);
  assert.equal(actual.version, 2);
  assert.equal(actual.cp, '01234');
});

test('las direcciones no consumen cuota de clientes y la suscripción vencida conserva solo lectura', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) SELECT $1,'persona','Cliente '||n FROM generate_series(1,29)n",
      [principal.cuenta.id],
    ),
  );
  const fila = await crear(principal.token, cliente_id);
  await crear(principal.token, cliente_id);
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      principal.cuenta.id,
    ]),
  );
  assert.equal((await listar(principal.token, cliente_id)).datos.length, 2);
  for (const [metodo, direccion, cuerpo] of operaciones(cliente_id, fila.id).filter(
    (o) => o[0] !== 'GET',
  ))
    await error(await pedir(metodo, direccion, principal.token, cuerpo), 403, 'SIN_PERMISO');
  await enEmpresa(principal.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
      principal.cuenta.id,
    ]),
  );
  await error(await pedir('GET', ruta(cliente_id), principal.token), 403, 'SIN_PERMISO');
});

test('sin la capacidad CRM no se permite ninguna ruta de direcciones', async () => {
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

test('valida códigos postales, tipos, tamaños y cuerpos estrictos sin cambiar padre ni datos del servidor', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id, { cp: '01234' });
  for (const campo of [
    'cliente_id',
    'empresa_id',
    'id',
    'creado_por',
    'actualizado_por',
    'eliminado_en',
    'version',
    'versiones_campos',
  ])
    await error(
      await pedir('POST', ruta(cliente_id), principal.token, {
        tipo: 'fiscal',
        calle: 'No guardar',
        [campo]: null,
      }),
      400,
      'VALIDACION',
    );
  for (const cp of [1234, '1234', '012345', '01A34']) {
    await error(
      await pedir('POST', ruta(cliente_id), principal.token, {
        tipo: 'entrega',
        calle: 'No guardar',
        cp,
      }),
      400,
      'VALIDACION',
    );
    await error(
      await pedir('PATCH', ruta(cliente_id, fila.id), principal.token, { version: 1, cp }),
      400,
      'VALIDACION',
    );
  }
  for (const cuerpo of [
    { version: 1 },
    { calle: 'Cambio' },
    { version: 0, calle: 'Cambio' },
    { version: 1, cliente_id },
    { version: 1, tipo: 'otro' },
    { version: 1, calle: ' ' },
    { version: 1, num_exterior: 'a'.repeat(41) },
    { version: 1, referencias: 'a'.repeat(10001) },
  ])
    await error(
      await pedir('PATCH', ruta(cliente_id, fila.id), principal.token, cuerpo),
      400,
      'VALIDACION',
    );
  for (const query of [
    'limit=51',
    'cursor=texto',
    'q=uno&q=dos',
    'tipo=otra',
    'tipo=fiscal&tipo=entrega',
    `cliente_id=${cliente_id}`,
    `empresa_id=${principal.cuenta.id}`,
  ])
    await error(
      await pedir('GET', `${ruta(cliente_id)}?${query}`, principal.token),
      400,
      'VALIDACION',
    );
  await error(
    await pedir('DELETE', ruta(cliente_id, fila.id), principal.token, {}),
    400,
    'VALIDACION',
  );
  await error(await pedir('GET', ruta('texto'), principal.token), 400, 'VALIDACION');
  await error(await pedir('GET', ruta(cliente_id, 'texto'), principal.token), 400, 'VALIDACION');
  assert.deepEqual(await detalle(principal.token, cliente_id, fila.id), fila);
});

test('un fallo de auditoría revierte altas, ediciones y bajas de direcciones', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    for (const [metodo, direccion, cuerpo] of operaciones(cliente_id, fila.id).filter(
      (o) => o[0] !== 'GET',
    ))
      assert.equal((await pedir(metodo, direccion, principal.token, cuerpo)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await detalle(principal.token, cliente_id, fila.id), fila);
  assert.equal((await listar(principal.token, cliente_id)).datos.length, 1);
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
          reloj = setTimeout(() => resolver(false), 5000);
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

for (const [metodo, cambio] of /** @type {const} */ ([
  ['POST', 'UPDATE cliente SET eliminado_en=now() WHERE id=$1'],
  ['PATCH', 'UPDATE cliente SET responsable_id=NULL WHERE id=$1'],
  ['DELETE', 'UPDATE cliente SET bloqueado_en=now() WHERE id=$1'],
]))
  test(`${metodo} revalida el padre después de esperar su baja, reasignación o bloqueo`, async () => {
    const principal = await iniciar('vendedor');
    const cliente_id = await padre(principal);
    const fila = await crear(principal.token, cliente_id);
    const cuerpo =
      metodo === 'POST'
        ? { tipo: 'entrega', calle: 'No guardar' }
        : { version: 1, ...(metodo === 'PATCH' ? { calle: 'No guardar' } : {}) };
    const respuesta = await esperandoCupo(
      principal,
      () =>
        pedir(metodo, ruta(cliente_id, metodo === 'POST' ? '' : fila.id), principal.token, cuerpo),
      () => cliente.query(cambio, [cliente_id]),
    );
    await error(respuesta, 404, 'NO_ENCONTRADO');
    await enEmpresa(principal.cuenta.id, async () => {
      const historica = await cliente.query(
        'SELECT id::text,version,eliminado_en FROM direccion WHERE cliente_id=$1',
        [cliente_id],
      );
      assert.equal(historica.rows.length, 1);
      assert.equal(historica.rows[0].id, fila.id);
      assert.equal(historica.rows[0].version, 1);
      assert.equal(historica.rows[0].eliminado_en, null);
    });
  });

test('una suspensión durante la espera impide editar direcciones con una sesión anterior', async () => {
  const principal = await iniciar();
  const cliente_id = await padre(principal);
  const fila = await crear(principal.token, cliente_id);
  const respuesta = await esperandoCupo(
    principal,
    () =>
      pedir('PATCH', ruta(cliente_id, fila.id), principal.token, {
        version: 1,
        calle: 'No guardar',
      }),
    () =>
      cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
        principal.cuenta.membresia_id,
      ]),
  );
  await error(respuesta, 401, 'NO_AUTENTICADO');
  await enEmpresa(principal.cuenta.id, async () => {
    const actual = await cliente.query('SELECT version,calle FROM direccion WHERE id=$1', [
      fila.id,
    ]);
    assert.equal(actual.rows[0].version, 1);
    assert.equal(actual.rows[0].calle, fila.calle);
  });
});

test('las cinco rutas exigen autenticación', async () => {
  for (const [metodo, direccion, cuerpo] of operaciones(crearId(), crearId()))
    await error(await pedir(metodo, direccion, '', cuerpo), 401, 'NO_AUTENTICADO');
});

test('OpenAPI documenta operaciones autenticadas, filtros y cuerpos sin padre ni metadatos privados', () => {
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [direccion, metodos] of /** @type {const} */ ([
    ['/api/v1/clientes/{cliente_id}/direcciones', ['get', 'post']],
    ['/api/v1/clientes/{cliente_id}/direcciones/{id}', ['get', 'patch', 'delete']],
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
  const parametros = documento.paths['/api/v1/clientes/{cliente_id}/direcciones']?.get?.parameters;
  for (const nombre of ['cliente_id', 'limit', 'cursor', 'q', 'tipo'])
    assert.ok(parametros?.some((p) => 'name' in p && p.name === nombre));
});
