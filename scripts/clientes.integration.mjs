import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, cuentaVerificada, empresaDelCorreo, origen, post } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  authAccesoRespuestaSchema,
  clienteSchema,
  clienteConsultaSchema,
  clientesListaRespuestaSchema,
  crearId,
  syncPushRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
/** @type {typeof import('../apps/api/src/auth/seguridad.js')} */
const seguridad = requireApi('./dist/auth/seguridad.js');
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');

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

/** @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol */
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
  return { cuenta, tokens: authAccesoRespuestaSchema.parse(await respuesta.json()) };
}

/** @param {'GET'|'POST'|'PATCH'|'DELETE'} metodo @param {string} ruta @param {string} token @param {unknown} cuerpo @param {Record<string,string>} cabeceras */
function pedir(metodo, ruta = 'clientes', token = '', cuerpo = undefined, cabeceras = {}) {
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
/** @param {Response} respuesta @param {number} estado @param {string} codigo */
async function error(respuesta, estado, codigo) {
  assert.equal(respuesta.status, estado);
  const datos = await respuesta.json();
  assert.equal(datos.code, codigo);
  return datos;
}
/** @param {string} token @param {Record<string,unknown>} datos */
async function crear(token, datos = {}) {
  const respuesta = await pedir('POST', 'clientes', token, {
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'prospecto',
    ...datos,
  });
  assert.equal(respuesta.status, 201);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return clienteSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} consulta */
async function listar(token, consulta = '') {
  const respuesta = await pedir('GET', `clientes${consulta}`, token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return clientesListaRespuestaSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} id */
async function detalle(token, id) {
  const respuesta = await pedir('GET', `clientes/${id}`, token);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return clienteSchema.parse(await respuesta.json());
}
/** @param {string} token @param {string} id @param {Record<string,unknown>} datos */
async function editar(token, id, datos) {
  const respuesta = await pedir('PATCH', `clientes/${id}`, token, datos);
  assert.equal(respuesta.status, 200);
  return clienteSchema.parse(await respuesta.json());
}
/** @param {{id:string;membresia_id:string}} cuenta @param {Record<string,unknown>} datos */
async function sembrar(cuenta, datos = {}) {
  return enEmpresa(cuenta.id, async () => {
    const fila = await cliente.query(
      `INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id,ciclo,correo,rfc,telefono,whatsapp,saldo_cache,creado_por,
      eliminado_en,bloqueado_en,anonimizado_en)
      VALUES($1,'persona',$2,$3,$4,$5,'XAXX010101000','+525500000001','+525500000002',-0.01,$6,
        CASE WHEN $7::boolean THEN now() ELSE NULL END,CASE WHEN $8::boolean THEN now() ELSE NULL END,CASE WHEN $9::boolean THEN now() ELSE NULL END) RETURNING id::text`,
      [
        cuenta.id,
        datos.nombre ?? 'Cliente sintético',
        Object.hasOwn(datos, 'responsable_id') ? datos.responsable_id : cuenta.membresia_id,
        datos.ciclo ?? 'prospecto',
        datos.correo ?? 'privado@ejemplo.invalid',
        cuenta.membresia_id,
        datos.eliminado ?? false,
        datos.bloqueado ?? false,
        datos.anonimizado ?? false,
      ],
    );
    return /** @type {string} */ (fila.rows[0].id);
  });
}

/** @param {Awaited<ReturnType<typeof iniciar>>} principal @param {'dueno'|'vendedor'|'caja_almacen'|'contador'} rol */
async function miembro(principal, rol = 'vendedor') {
  const otra = await iniciar();
  const identidad = await enEmpresa(principal.cuenta.id, async () => {
    const membresia = await cliente.query(
      'INSERT INTO membresia(empresa_id,usuario_id,rol_id,alcance_datos) SELECT $1,$2,id,$4 FROM rol WHERE empresa_id IS NULL AND clave=$3 RETURNING id::text',
      [principal.cuenta.id, otra.cuenta.usuario_id, rol, rol === 'vendedor' ? 'propios' : 'todos'],
    );
    const sesion = await cliente.query(
      "INSERT INTO sesion(usuario_id,empresa_id,refresh_hash,familia_id,expira_en) VALUES($1,$2,$3,uuidv7(),now()+interval '30 days') RETURNING id::text",
      [otra.cuenta.usuario_id, principal.cuenta.id, seguridad.crearTokenOpaco().hash],
    );
    return { membresia: membresia.rows[0].id, sesion: sesion.rows[0].id };
  });
  const token = await app.get(seguridad.AccessTokenService).crear(
    {
      empresa_id: principal.cuenta.id,
      usuario_id: otra.cuenta.usuario_id,
      membresia_id: identidad.membresia,
      rol,
    },
    identidad.sesion,
  );
  return { token, membresia: /** @type {string} */ (identidad.membresia) };
}

test('CRUD conserva centavos, E.164, autoría y oposición al contacto sin exponer metadatos internos', async () => {
  const { cuenta, tokens } = await iniciar();
  const fila = await crear(tokens.access_token, {
    nombre: ' José sintético ',
    whatsapp: '55 0000 0002',
    correo: 'PERSONA@EJEMPLO.INVALID',
    limite_credito: '999999999999.99',
    acepta_contacto: false,
  });
  assert.equal(fila.nombre, 'José sintético');
  assert.equal(fila.whatsapp, '+525500000002');
  assert.equal(fila.correo, 'persona@ejemplo.invalid');
  assert.equal(fila.limite_credito, '999999999999.99');
  assert.equal(fila.acepta_contacto, false);
  assert.equal(fila.saldo_cache, '0.00');
  assert.equal(fila.responsable_id, cuenta.membresia_id);
  assert.equal(fila.creado_por, cuenta.membresia_id);
  assert.equal(fila.empresa_id, cuenta.id);
  assert.equal(fila.version, 1);
  assert.deepEqual(await detalle(tokens.access_token, fila.id), fila);
  const cambiada = await editar(tokens.access_token, fila.id, {
    version: 1,
    nombre: 'Cambio sintético',
    telefono: '55 0000 0003',
    limite_credito: '0.01',
  });
  assert.equal(cambiada.version, 2);
  assert.equal(cambiada.acepta_contacto, false);
  assert.equal(cambiada.limite_credito, '0.01');
  assert.equal(cambiada.actualizado_por, cuenta.membresia_id);
  const baja = await pedir('DELETE', `clientes/${fila.id}`, tokens.access_token, { version: 2 });
  assert.equal(baja.status, 200);
  const retirada = clienteSchema.parse(await baja.json());
  assert.equal(retirada.version, 3);
  assert.ok(retirada.eliminado_en);
  await error(await pedir('GET', `clientes/${fila.id}`, tokens.access_token), 404, 'NO_ENCONTRADO');
  assert.equal((await listar(tokens.access_token)).datos.length, 0);
  await enEmpresa(cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT id FROM cliente WHERE id=$1', [fila.id])).rowCount,
      1,
    );
    const eventos = await cliente.query(
      "SELECT accion,entidad_id::text,cambios FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='cliente' ORDER BY id",
      [cuenta.id],
    );
    assert.deepEqual(
      eventos.rows.map((f) => f.accion),
      ['crear', 'actualizar', 'eliminar'],
    );
    assert.ok(eventos.rows.every((f) => f.entidad_id === fila.id && f.cambios === null));
  });
  const cruda = await pedir('GET', 'clientes', tokens.access_token);
  assert.equal(JSON.stringify(await cruda.json()).includes('versiones_campos'), false);
});

test('buscar sin acentos, por parecido y por datos de contacto no interpreta SQL ni comodines', async () => {
  const { cuenta, tokens } = await iniciar();
  const jose = await sembrar(cuenta, { nombre: 'José Hernández' });
  await sembrar(cuenta, { nombre: 'Negocio distinto', correo: 'otro@ejemplo.invalid' });
  for (const q of ['jose', 'JOSÉ', 'José Hernandes', 'privado@ejemplo.invalid']) {
    const pagina = await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`);
    assert.deepEqual(
      pagina.datos.map((f) => f.id),
      [jose],
    );
  }
  for (const q of ['%', '_', "' OR 1=1 --"])
    assert.equal(
      (await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`)).datos.length,
      0,
    );
});

test('página por cursor sin repetir e intersecta responsable y ciclo conservando clientes inactivos', async () => {
  const { cuenta, tokens } = await iniciar();
  const ids = [];
  for (const ciclo of ['prospecto', 'cliente', 'inactivo'])
    ids.push(await sembrar(cuenta, { ciclo }));
  await sembrar(cuenta, { responsable_id: null });
  let cursor = '';
  const recorridos = [];
  do {
    const pagina = await listar(
      tokens.access_token,
      `?limit=1${cursor ? `&cursor=${cursor}` : ''}`,
    );
    recorridos.push(...pagina.datos.map((f) => f.id));
    cursor = pagina.siguiente_cursor ?? '';
  } while (cursor);
  assert.equal(new Set(recorridos).size, 4);
  assert.equal(recorridos.length, 4);
  assert.deepEqual(
    (
      await listar(tokens.access_token, `?responsable_id=${cuenta.membresia_id}&ciclo=inactivo`)
    ).datos.map((f) => f.id),
    [ids[2]],
  );
});

test('RLS y filtros del servidor aíslan lista, detalle, alta, edición y baja de otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const id = await sembrar(b.cuenta);
  assert.equal((await listar(a.tokens.access_token)).datos.length, 0);
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await pedir(
        metodo,
        `clientes/${id}`,
        a.tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'No guardar' } : {}) },
      ),
      404,
      'NO_ENCONTRADO',
    );
  await error(
    await pedir('POST', 'clientes', a.tokens.access_token, {
      tipo: 'persona',
      nombre: 'Ajeno',
      ciclo: 'cliente',
      empresa_id: b.cuenta.id,
    }),
    400,
    'VALIDACION',
  );
  await error(
    await pedir('GET', `clientes?empresa_id=${b.cuenta.id}`, a.tokens.access_token),
    400,
    'VALIDACION',
  );
  const falsa = await pedir('GET', 'clientes', a.tokens.access_token, undefined, {
    'X-Empresa-Id': b.cuenta.id,
  });
  assert.equal(falsa.status, 200);
  assert.equal((await falsa.json()).datos.length, 0);
  assert.equal((await detalle(b.tokens.access_token, id)).version, 1);
});

for (const rol of /** @type {const} */ (['caja_almacen', 'contador'])) {
  test(`${rol} consulta clientes y no puede dar de alta, editar ni eliminar`, async () => {
    const { cuenta, tokens } = await iniciar(rol);
    const id = await sembrar(cuenta);
    const respuesta = await pedir('GET', `clientes/${id}`, tokens.access_token);
    assert.equal(respuesta.status, 200);
    const fila = await respuesta.json();
    if (rol === 'caja_almacen') {
      assert.deepEqual(Object.keys(fila).sort(), ['id', 'nombre', 'saldo_cache', 'telefono']);
      assert.equal(clienteConsultaSchema.parse(fila).saldo_cache, '-0.01');
      assert.deepEqual(
        Object.keys((await listar(tokens.access_token)).datos[0] ?? {}).sort(),
        Object.keys(fila).sort(),
      );
      for (const q of ['privado@ejemplo.invalid', 'XAXX010101000', '+525500000002'])
        assert.equal(
          (await listar(tokens.access_token, `?q=${encodeURIComponent(q)}`)).datos.length,
          0,
        );
      assert.equal((await listar(tokens.access_token, '?q=5500000001')).datos.length, 1);
      for (const filtro of ['ciclo=prospecto', `responsable_id=${cuenta.membresia_id}`])
        await error(
          await pedir('GET', `clientes?${filtro}`, tokens.access_token),
          403,
          'SIN_PERMISO',
        );
    } else assert.equal(clienteSchema.parse(fila).correo, 'privado@ejemplo.invalid');
    for (const [metodo, ruta, cuerpo] of /** @type {const} */ ([
      ['POST', 'clientes', { tipo: 'persona', nombre: 'No guardar', ciclo: 'prospecto' }],
      ['PATCH', `clientes/${id}`, { version: 1, nombre: 'No guardar' }],
      ['DELETE', `clientes/${id}`, { version: 1 }],
    ]))
      await error(await pedir(metodo, ruta, tokens.access_token, cuerpo), 403, 'SIN_PERMISO');
  });
}

test('vendedor propio no amplía alcance por filtros, reasignación ni id; todos se aplica sin renovar token', async () => {
  const vendedor = await iniciar('vendedor');
  const otro = await miembro(vendedor);
  const propio = await sembrar(vendedor.cuenta);
  const ajeno = await sembrar(vendedor.cuenta, { responsable_id: otro.membresia });
  await sembrar(vendedor.cuenta, { responsable_id: null });
  assert.deepEqual(
    (await listar(vendedor.tokens.access_token)).datos.map((f) => f.id),
    [propio],
  );
  assert.equal(
    (await listar(vendedor.tokens.access_token, `?responsable_id=${otro.membresia}`)).datos.length,
    0,
  );
  for (const metodo of /** @type {const} */ (['GET', 'PATCH', 'DELETE']))
    await error(
      await pedir(
        metodo,
        `clientes/${ajeno}`,
        vendedor.tokens.access_token,
        metodo === 'GET'
          ? undefined
          : { version: 1, ...(metodo === 'PATCH' ? { nombre: 'No guardar' } : {}) },
      ),
      404,
      'NO_ENCONTRADO',
    );
  for (const responsable_id of [null, otro.membresia]) {
    await error(
      await pedir('POST', 'clientes', vendedor.tokens.access_token, {
        tipo: 'persona',
        nombre: 'No guardar',
        ciclo: 'prospecto',
        responsable_id,
      }),
      403,
      'SIN_PERMISO',
    );
    await error(
      await pedir('PATCH', `clientes/${propio}`, vendedor.tokens.access_token, {
        version: 1,
        responsable_id,
      }),
      403,
      'SIN_PERMISO',
    );
  }
  assert.equal(
    (await crear(vendedor.tokens.access_token)).responsable_id,
    vendedor.cuenta.membresia_id,
  );
  await enEmpresa(vendedor.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      vendedor.cuenta.membresia_id,
    ]),
  );
  assert.equal((await listar(vendedor.tokens.access_token)).datos.length, 4);
  assert.equal(
    (await editar(vendedor.tokens.access_token, ajeno, { version: 1, nombre: 'Cambio autorizado' }))
      .nombre,
    'Cambio autorizado',
  );
  assert.equal(
    (await crear(vendedor.tokens.access_token, { responsable_id: null })).responsable_id,
    null,
  );
});

test('el responsable debe ser una membresía propia y vigente', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const suspendido = await miembro(a);
  await enEmpresa(a.cuenta.id, () =>
    cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [suspendido.membresia]),
  );
  const fila = await crear(a.tokens.access_token);
  for (const responsable_id of [b.cuenta.membresia_id, suspendido.membresia, crearId()]) {
    await error(
      await pedir('POST', 'clientes', a.tokens.access_token, {
        tipo: 'persona',
        nombre: 'No guardar',
        ciclo: 'prospecto',
        responsable_id,
      }),
      400,
      'VALIDACION',
    );
    await error(
      await pedir('PATCH', `clientes/${fila.id}`, a.tokens.access_token, {
        version: 1,
        responsable_id,
      }),
      400,
      'VALIDACION',
    );
  }
  assert.equal((await detalle(a.tokens.access_token, fila.id)).version, 1);
});

test('Gratis admite 30 clientes, serializa el último cupo y permite edición/baja al alcanzar el máximo', async () => {
  const { cuenta, tokens } = await iniciar();
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) SELECT $1,'persona','Cliente sintético '||n FROM generate_series(1,29)n",
      [cuenta.id],
    ),
  );
  const respuestas = await Promise.all(
    ['Uno', 'Dos'].map((nombre) =>
      pedir('POST', 'clientes', tokens.access_token, {
        tipo: 'persona',
        nombre,
        ciclo: 'prospecto',
      }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 403]);
  const ganadora = respuestas.find((r) => r.status === 201);
  const rechazada = respuestas.find((r) => r.status === 403);
  assert.ok(ganadora && rechazada);
  const rechazo = await error(rechazada, 403, 'LIMITE_DEL_PLAN');
  assert.equal(rechazo.limite, 'clientes');
  assert.equal(rechazo.usado, 30);
  assert.equal(rechazo.maximo, 30);
  const fila = clienteSchema.parse(await ganadora.json());
  assert.equal((await listar(tokens.access_token)).datos.length, 30);
  const actual = await editar(tokens.access_token, fila.id, {
    version: 1,
    nombre: 'Edición con cupo lleno',
  });
  const baja = await pedir('DELETE', `clientes/${fila.id}`, tokens.access_token, {
    version: actual.version,
  });
  assert.equal(baja.status, 200);
  await crear(tokens.access_token);
});

test('una reducción de límite conserva datos y la suscripción vencida permite solo lectura', async () => {
  const { cuenta, tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  await crear(tokens.access_token);
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'limite','clientes',1 FROM suscripcion WHERE empresa_id=$1",
      [cuenta.id],
    ),
  );
  assert.equal((await listar(tokens.access_token)).datos.length, 2);
  await editar(tokens.access_token, fila.id, { version: 1, nombre: 'Edición permitida' });
  await error(
    await pedir('POST', 'clientes', tokens.access_token, {
      tipo: 'persona',
      nombre: 'No guardar',
      ciclo: 'prospecto',
    }),
    403,
    'LIMITE_DEL_PLAN',
  );
  await enEmpresa(cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [cuenta.id]),
  );
  assert.equal((await listar(tokens.access_token)).datos.length, 2);
  for (const metodo of /** @type {const} */ (['POST', 'PATCH', 'DELETE']))
    await error(
      await pedir(
        metodo,
        metodo === 'POST' ? 'clientes' : `clientes/${fila.id}`,
        tokens.access_token,
        metodo === 'POST'
          ? { tipo: 'persona', nombre: 'No guardar', ciclo: 'prospecto' }
          : { version: 2, nombre: 'No guardar' },
      ),
      403,
      'SIN_PERMISO',
    );
});

test('retirar CRM rechaza las rutas y cancelar la suscripción no permite consultar', async () => {
  const { cuenta, tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  await enEmpresa(cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1",
      [cuenta.id],
    ),
  );
  for (const ruta of ['clientes', `clientes/${fila.id}`])
    await error(await pedir('GET', ruta, tokens.access_token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await error(
    await pedir('PATCH', `clientes/${fila.id}`, tokens.access_token, {
      version: 1,
      nombre: 'No guardar',
    }),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  await enEmpresa(cuenta.id, async () => {
    await cliente.query('UPDATE suscripcion_ajuste SET activo=false WHERE empresa_id=$1', [
      cuenta.id,
    ]);
    await cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
      cuenta.id,
    ]);
  });
  await error(await pedir('GET', 'clientes', tokens.access_token), 403, 'SIN_PERMISO');
});

test('REST rechaza toda versión obsoleta sin mezclar campos y confirma una sola edición concurrente', async () => {
  const { tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  const respuestas = await Promise.all(
    ['Primera edición', 'Segunda edición'].map((nombre) =>
      pedir('PATCH', `clientes/${fila.id}`, tokens.access_token, { version: 1, nombre }),
    ),
  );
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  for (const metodo of /** @type {const} */ (['PATCH', 'DELETE']))
    await error(
      await pedir(metodo, `clientes/${fila.id}`, tokens.access_token, {
        version: 1,
        ...(metodo === 'PATCH' ? { acepta_contacto: false } : {}),
      }),
      409,
      'VERSION_CONFLICT',
    );
  const actual = await detalle(tokens.access_token, fila.id);
  assert.equal(actual.version, 2);
  assert.equal(actual.acepta_contacto, true);
});

test('clientes retirados, bloqueados o anonimizados quedan fuera de las rutas operativas', async () => {
  const { cuenta, tokens } = await iniciar();
  for (const estado of ['eliminado', 'bloqueado', 'anonimizado']) {
    const id = await sembrar(cuenta, { [estado]: true });
    await error(await pedir('GET', `clientes/${id}`, tokens.access_token), 404, 'NO_ENCONTRADO');
    await error(
      await pedir('PATCH', `clientes/${id}`, tokens.access_token, {
        version: 1,
        nombre: 'No guardar',
      }),
      404,
      'NO_ENCONTRADO',
    );
    await error(
      await pedir('DELETE', `clientes/${id}`, tokens.access_token, { version: 1 }),
      404,
      'NO_ENCONTRADO',
    );
  }
  assert.equal((await listar(tokens.access_token)).datos.length, 0);
});

test('Zod rechaza campos de servidor, versiones, cuerpos vacíos y filtros inválidos', async () => {
  const { tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  for (const campo of [
    'id',
    'empresa_id',
    'creado_por',
    'saldo_cache',
    'origen',
    'versiones_campos',
    'eliminado_en',
    'bloqueado_en',
    'anonimizado_en',
    'aviso_entregado_en',
  ])
    await error(
      await pedir('POST', 'clientes', tokens.access_token, {
        tipo: 'persona',
        nombre: 'No guardar',
        ciclo: 'cliente',
        [campo]: null,
      }),
      400,
      'VALIDACION',
    );
  for (const cuerpo of [
    { version: 1 },
    { nombre: 'No guardar' },
    { version: 0, nombre: 'No guardar' },
    { version: 1, whatsapp: 'texto' },
    { version: 1, saldo_cache: '1.00' },
  ])
    await error(
      await pedir('PATCH', `clientes/${fila.id}`, tokens.access_token, cuerpo),
      400,
      'VALIDACION',
    );
  for (const query of [
    'limit=51',
    'cursor=otro',
    'ciclo=otro',
    'responsable_id=otro',
    'q=uno&q=dos',
  ])
    await error(await pedir('GET', `clientes?${query}`, tokens.access_token), 400, 'VALIDACION');
  await error(
    await pedir('DELETE', `clientes/${fila.id}`, tokens.access_token, {}),
    400,
    'VALIDACION',
  );
  await error(await pedir('GET', 'clientes/no-es-uuid', tokens.access_token), 400, 'VALIDACION');
});

test('un fallo posterior de auditoría revierte altas, ediciones y bajas', async () => {
  const { cuenta, tokens } = await iniciar();
  const fila = await crear(tokens.access_token);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar.bind(bitacora);
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría.');
  };
  try {
    for (const [metodo, ruta, cuerpo] of /** @type {const} */ ([
      ['POST', 'clientes', { tipo: 'persona', nombre: 'No guardar', ciclo: 'prospecto' }],
      ['PATCH', `clientes/${fila.id}`, { version: 1, nombre: 'No guardar' }],
      ['DELETE', `clientes/${fila.id}`, { version: 1 }],
    ]))
      assert.equal((await pedir(metodo, ruta, tokens.access_token, cuerpo)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await detalle(tokens.access_token, fila.id), fila);
  await enEmpresa(cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query('SELECT count(*)::int AS cantidad FROM cliente WHERE empresa_id=$1', [
          cuenta.id,
        ])
      ).rows[0].cantidad,
      1,
    ),
  );
});

test('REST y sync comparten datos: op_id repetido, mezcla por campo y baja que prevalece', async () => {
  const { cuenta, tokens } = await iniciar();
  const id = crearId();
  const alta = {
    op_id: crearId(),
    entidad: 'cliente',
    entidad_id: id,
    tipo: 'cliente.crear',
    base_version: null,
    datos: { tipo: 'persona', nombre: 'Cliente sin conexión', ciclo: 'prospecto' },
    creada_en: '2026-01-01T00:00:00Z',
  };
  /** @param {unknown} op */
  async function push(op) {
    const respuesta = await pedir(
      'POST',
      'sync/push',
      tokens.access_token,
      { operaciones: [op] },
      { 'X-App-Version': '0.0.0' },
    );
    assert.equal(respuesta.status, 200);
    return syncPushRespuestaSchema.parse(await respuesta.json()).resultados[0];
  }
  const primera = await push(alta);
  assert.equal(primera?.estado, 'ok');
  assert.deepEqual(await push(alta), primera);
  await editar(tokens.access_token, id, { version: 1, nombre: 'Nombre oficial' });
  const cambio = {
    ...alta,
    op_id: crearId(),
    tipo: 'cliente.actualizar',
    base_version: 1,
    datos: { whatsapp: '55 0000 0002' },
  };
  assert.equal((await push(cambio))?.estado, 'ok');
  assert.equal((await detalle(tokens.access_token, id)).whatsapp, '+525500000002');
  const conflicto = await push({
    ...cambio,
    op_id: crearId(),
    datos: { nombre: 'Nombre antiguo' },
  });
  assert.equal(conflicto?.estado, 'conflicto');
  const actual = await detalle(tokens.access_token, id);
  assert.equal(actual.nombre, 'Nombre oficial');
  assert.equal(actual.version, 3);
  assert.equal(
    (await push({ ...cambio, op_id: crearId(), tipo: 'cliente.eliminar', datos: {} }))?.estado,
    'ok',
  );
  await error(await pedir('GET', `clientes/${id}`, tokens.access_token), 404, 'NO_ENCONTRADO');
  await enEmpresa(cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query('SELECT count(*)::int AS cantidad FROM cliente WHERE empresa_id=$1', [
          cuenta.id,
        ])
      ).rows[0].cantidad,
      1,
    ),
  );
});

test('todas las rutas de clientes exigen autenticación', async () => {
  for (const [metodo, ruta, cuerpo] of /** @type {const} */ ([
    ['GET', 'clientes', undefined],
    ['GET', `clientes/${crearId()}`, undefined],
    ['POST', 'clientes', {}],
    ['PATCH', `clientes/${crearId()}`, {}],
    ['DELETE', `clientes/${crearId()}`, {}],
  ]))
    await error(await pedir(metodo, ruta, '', cuerpo), 401, 'NO_AUTENTICADO');
});

test('una suspensión mientras REST espera el cupo impide guardar el cliente', async () => {
  const { cuenta, tokens } = await iniciar();
  const limites = app.get(LimitesService);
  const bloquear = limites.bloquearEmpresa;
  let avisar = () => {};
  const llegada = new Promise((resolver) => {
    avisar = () => resolver(true);
  });
  limites.bloquearEmpresa = () => {
    avisar();
    return bloquear.call(limites);
  };
  let abierta = true;
  let reloj;
  await cliente.query('BEGIN');
  await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [cuenta.id]);
  await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
    `nucleo:cupos:${cuenta.id}`,
  ]);
  const solicitud = pedir('POST', 'clientes', tokens.access_token, {
    tipo: 'persona',
    nombre: 'No guardar',
    ciclo: 'prospecto',
  });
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
    await cliente.query("UPDATE membresia SET estado='suspendida' WHERE id=$1", [
      cuenta.membresia_id,
    ]);
    await cliente.query('COMMIT');
    abierta = false;
    await error(await solicitud, 401, 'NO_AUTENTICADO');
  } finally {
    clearTimeout(reloj);
    if (abierta) await cliente.query('ROLLBACK');
    limites.bloquearEmpresa = bloquear;
    await solicitud;
  }
  await enEmpresa(cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query('SELECT count(*)::int AS cantidad FROM cliente WHERE empresa_id=$1', [
          cuenta.id,
        ])
      ).rows[0].cantidad,
      0,
    ),
  );
});

test('OpenAPI documenta CRUD autenticado, filtros y las dos proyecciones de respuesta', () => {
  /** @type {ReturnType<typeof import('../apps/api/node_modules/@nestjs/swagger/dist/swagger-module.js').SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  for (const [ruta, metodos] of /** @type {const} */ ([
    ['/api/v1/clientes', ['get', 'post']],
    ['/api/v1/clientes/{id}', ['get', 'patch', 'delete']],
  ]))
    for (const metodo of metodos) {
      const operacion = documento.paths[ruta]?.[metodo];
      assert.ok(operacion);
      assert.ok(operacion.security?.some((s) => Object.hasOwn(s, 'bearer')));
      assert.ok(operacion.responses?.[metodo === 'post' ? '201' : '200']);
    }
  const consulta = documento.paths['/api/v1/clientes']?.get;
  for (const nombre of ['limit', 'cursor', 'q', 'responsable_id', 'ciclo'])
    assert.ok(consulta?.parameters?.some((p) => 'name' in p && p.name === nombre));
  const respuesta = documento.paths['/api/v1/clientes/{id}']?.get?.responses?.['200'];
  assert.ok(respuesta && 'content' in respuesta);
  const referencia = respuesta.content?.['application/json']?.schema;
  assert.ok(referencia && '$ref' in referencia);
  const nombre = referencia.$ref.split('/').at(-1);
  assert.ok(nombre);
  const contrato = documento.components?.schemas?.[nombre];
  assert.ok(contrato && 'anyOf' in contrato);
  assert.equal(contrato.anyOf?.length, 2);
});
