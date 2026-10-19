import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  app,
  cliente,
  iniciar,
  enEmpresa,
  pedir,
  error,
  crearCliente,
} from './etiquetas-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  crearId,
  clienteEtiquetaSchema,
  syncPushRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');

/** @param {'asignar'|'reactivar'|'eliminar'} accion @param {import('../packages/shared/dist/index.js').OperacionPush['datos']} datos @param {string} id @param {number|null} base @returns {import('../packages/shared/dist/index.js').OperacionPush} */
function operacion(accion, datos, id = crearId(), base = null) {
  return {
    op_id: crearId(),
    tipo: `cliente_etiqueta.${accion}`,
    entidad: 'cliente_etiqueta',
    entidad_id: id,
    base_version: base,
    datos,
    creada_en: '2026-01-01T00:00:00Z',
  };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function preparar(p) {
  const cliente_id = await crearCliente(p);
  const etiqueta_id = await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Etiqueta sintética') RETURNING id::text",
      [p.cuenta.id],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
  return { cliente_id, etiqueta_id };
}
/** @param {{cliente_id:string,etiqueta_id:string}} par @param {string} id */
function alta(par, id = crearId()) {
  return operacion('asignar', par, id);
}
/** @param {string} token @param {import('../packages/shared/dist/index.js').OperacionPush[]} operaciones */
async function push(token, operaciones) {
  const r = await pedir('POST', 'sync/push', token, { operaciones });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return syncPushRespuestaSchema.parse(await r.json()).resultados;
}
/** @param {string} token @param {import('../packages/shared/dist/index.js').OperacionPush} op */
async function unico(token, op) {
  const resultados = await push(token, [op]);
  assert.equal(resultados.length, 1);
  const resultado = resultados[0];
  assert.ok(resultado);
  return resultado;
}
/** @param {import('../packages/shared/dist/index.js').ResultadoSync|undefined} r */
function datos(r) {
  assert.ok(r);
  assert.ok('datos' in r);
  const fila = clienteEtiquetaSchema.parse(r.datos);
  assert.equal(fila.version, r.version);
  return fila;
}
/** @param {import('../packages/shared/dist/index.js').ResultadoSync|undefined} r @param {string} code */
function rechazo(r, code) {
  assert.ok(r);
  assert.equal(r.estado, 'rechazada');
  assert.ok('code' in r);
  assert.equal(r.code, code);
  assert.equal('datos' in r, false);
}
/** @param {string} empresa */
function contar(empresa) {
  return enEmpresa(
    empresa,
    async () =>
      (
        await cliente.query(
          `SELECT
    (SELECT count(*)::int FROM cliente_etiqueta WHERE empresa_id=$1) asociaciones,
    (SELECT count(*)::int FROM operacion_sync WHERE empresa_id=$1) operaciones,
    (SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='cliente_etiqueta') auditorias`,
          [empresa],
        )
      ).rows[0],
  );
}
/** @param {string} token @param {string} padre @param {string} id */
async function detalle(token, padre, id) {
  const r = await pedir('GET', `clientes/${padre}/etiquetas/${id}`, token);
  assert.equal(r.status, 200);
  return clienteEtiquetaSchema.parse(await r.json());
}

test('reenvío devuelve la misma asociación pública y una sola auditoría sin confiar en los datos reenviados', async () => {
  const p = await iniciar();
  const dispositivo = crearId();
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO dispositivo(id,usuario_id,plataforma,nombre) VALUES($1,$2,'web','Prueba sintética')",
      [dispositivo, p.cuenta.usuario_id],
    );
    await cliente.query('UPDATE sesion SET dispositivo_id=$2 WHERE empresa_id=$1', [
      p.cuenta.id,
      dispositivo,
    ]);
  });
  const par = await preparar(p);
  const op = alta(par);
  const primera = await unico(p.token, op);
  assert.equal(primera.estado, 'ok');
  const fila = datos(primera);
  assert.equal(fila.id, op.entidad_id);
  assert.equal(fila.empresa_id, p.cuenta.id);
  assert.equal(fila.creado_por, p.cuenta.membresia_id);
  assert.equal(fila.actualizado_por, p.cuenta.membresia_id);
  assert.equal(fila.version, 1);
  assert.equal(fila.cliente_id, par.cliente_id);
  assert.equal(fila.etiqueta_id, par.etiqueta_id);
  assert.deepEqual(await unico(p.token, { ...op, datos: {}, base_version: 99 }), primera);
  assert.deepEqual(await detalle(p.token, par.cliente_id, fila.id), fila);
  assert.deepEqual(await contar(p.cuenta.id), { asociaciones: 1, operaciones: 1, auditorias: 1 });
  await enEmpresa(p.cuenta.id, async () => {
    const eventos = await cliente.query(
      "SELECT accion,cambios,dispositivo_id FROM bitacora_auditoria WHERE entidad_tipo='cliente_etiqueta' AND entidad_id=$1",
      [fila.id],
    );
    assert.equal(eventos.rows.length, 1);
    assert.equal(eventos.rows[0].accion, 'crear');
    assert.equal(eventos.rows[0].cambios, null);
    assert.equal(eventos.rows[0].dispositivo_id, dispositivo);
  });
});

test('el mismo op_id concurrente solo escribe una vez', async () => {
  const p = await iniciar();
  const op = alta(await preparar(p));
  const [a, b] = await Promise.all([unico(p.token, op), unico(p.token, op)]);
  assert.deepEqual(a, b);
  assert.deepEqual(await contar(p.cuenta.id), { asociaciones: 1, operaciones: 1, auditorias: 1 });
});

test('dos identidades propuestas para el mismo par convergen sin cambiar versión ni autoría', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const ops = [alta(par), alta(par)];
  const resultados = await Promise.all(ops.map((op) => unico(p.token, op)));
  assert.ok(resultados.every((r) => r.estado === 'ok'));
  assert.deepEqual(datos(resultados[0]), datos(resultados[1]));
  for (const [i, r] of resultados.entries()) {
    const op = ops[i];
    assert.ok(op);
    assert.equal(r.entidad_id, op.entidad_id);
    assert.deepEqual(await unico(p.token, op), r);
  }
  assert.deepEqual(await contar(p.cuenta.id), { asociaciones: 1, operaciones: 2, auditorias: 1 });
});

test('REST y push concurrentes asignan una sola fila y las siguientes altas no cambian la copia', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const [rest, sync] = await Promise.all([
    pedir('POST', `clientes/${par.cliente_id}/etiquetas`, p.token, {
      etiqueta_id: par.etiqueta_id,
      version: null,
    }),
    unico(p.token, alta(par)),
  ]);
  assert.equal(rest.status, 200);
  const fila = clienteEtiquetaSchema.parse(await rest.json());
  assert.deepEqual(datos(sync), fila);
  assert.deepEqual(datos(await unico(p.token, alta(par))), fila);
  assert.deepEqual(await contar(p.cuenta.id), { asociaciones: 1, operaciones: 2, auditorias: 1 });
});

test('la baja domina altas atrasadas y reactivar conserva identidad con versión exacta', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const op = alta(par);
  const inicial = await unico(p.token, op);
  const fila = datos(inicial);
  const eliminar = operacion('eliminar', {}, fila.id, 1);
  const baja = await unico(p.token, eliminar);
  assert.ok(datos(baja).eliminado_en);
  assert.equal(datos(baja).version, 2);
  const otraAlta = await unico(p.token, alta(par));
  assert.equal(otraAlta.estado, 'conflicto');
  assert.deepEqual(datos(otraAlta), datos(baja));
  assert.deepEqual(await unico(p.token, op), inicial);
  const antigua = await unico(p.token, operacion('reactivar', {}, fila.id, 1));
  assert.equal(antigua.estado, 'conflicto');
  assert.deepEqual(datos(antigua), datos(baja));
  const repetida = await unico(p.token, operacion('eliminar', {}, fila.id, 1));
  assert.deepEqual(datos(repetida), datos(baja));
  const reactivar = operacion('reactivar', {}, fila.id, 2);
  const activa = datos(await unico(p.token, reactivar));
  assert.equal(activa.id, fila.id);
  assert.equal(activa.creado_en, fila.creado_en);
  assert.equal(activa.creado_por, fila.creado_por);
  assert.equal(activa.eliminado_en, null);
  assert.equal(activa.version, 3);
  assert.deepEqual(datos(await unico(p.token, operacion('reactivar', {}, fila.id, 3))), activa);
  assert.deepEqual(datos(await unico(p.token, reactivar)), activa);
  const antes = await contar(p.cuenta.id);
  // Repetir una baja ya confirmada no vuelve a retirarla después de una reactivación.
  assert.deepEqual(await unico(p.token, eliminar), baja);
  assert.deepEqual(await detalle(p.token, par.cliente_id, fila.id), activa);
  assert.deepEqual(await contar(p.cuenta.id), antes);
  await enEmpresa(p.cuenta.id, async () => {
    const eventos = await cliente.query(
      "SELECT accion FROM bitacora_auditoria WHERE entidad_tipo='cliente_etiqueta' ORDER BY id",
    );
    assert.deepEqual(
      eventos.rows.map((f) => f.accion),
      ['crear', 'eliminar', 'actualizar'],
    );
  });
});

test('versiones futuras no retiran ni reactivan y una baja nueva gana sobre una reactivación', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const fila = datos(await unico(p.token, alta(par)));
  for (const accion of /** @type {const} */ (['eliminar', 'reactivar'])) {
    const r = await unico(p.token, operacion(accion, {}, fila.id, 99));
    assert.equal(r.estado, 'conflicto');
    assert.deepEqual(datos(r), fila);
  }
  await unico(p.token, operacion('eliminar', {}, fila.id, 1));
  await unico(p.token, operacion('reactivar', {}, fila.id, 2));
  const baja = await unico(p.token, {
    ...operacion('eliminar', {}, fila.id, 1),
    creada_en: '2000-01-01T00:00:00Z',
  });
  assert.equal(baja.estado, 'ok');
  assert.equal(datos(baja).version, 4);
  assert.ok(datos(baja).eliminado_en);
});

test('identidades ocupadas por otro par rechazan sin revelar ni trasladar y el lote continúa', async () => {
  const p = await iniciar();
  const a = await preparar(p);
  const b = { ...a, cliente_id: await crearCliente(p) };
  const fila = datos(await unico(p.token, alta(a)));
  const resultados = await push(p.token, [alta(b, fila.id), alta(b)]);
  rechazo(resultados[0], 'NO_ENCONTRADO');
  assert.ok(resultados[1]);
  assert.equal(resultados[1].estado, 'ok');
  // Tampoco se permite ocupar la identidad de otro par aunque el par destino ya exista.
  rechazo(await unico(p.token, alta(b, fila.id)), 'NO_ENCONTRADO');
  const otraEtiqueta = await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      "INSERT INTO etiqueta(empresa_id,nombre) VALUES($1,'Otra etiqueta sintética') RETURNING id::text",
      [p.cuenta.id],
    );
    return /** @type {string} */ (r.rows[0].id);
  });
  rechazo(
    await unico(p.token, alta({ ...a, etiqueta_id: otraEtiqueta }, fila.id)),
    'NO_ENCONTRADO',
  );
  assert.deepEqual(await detalle(p.token, a.cliente_id, fila.id), fila);
  assert.deepEqual(await contar(p.cuenta.id), { asociaciones: 2, operaciones: 5, auditorias: 2 });
});

test('RLS rechaza referencias ajenas y permite la misma identidad propuesta en otra empresa', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const parA = await preparar(a);
  const parB = await preparar(b);
  const op = alta(parA);
  const original = datos(await unico(a.token, op));
  for (const r of await push(b.token, [
    alta(parA),
    alta({ ...parB, etiqueta_id: parA.etiqueta_id }),
    operacion('eliminar', {}, original.id, 1),
    operacion('reactivar', {}, original.id, 1),
  ]))
    rechazo(r, 'NO_ENCONTRADO');
  const propia = datos(await unico(b.token, { ...op, datos: parB }));
  assert.equal(propia.id, original.id);
  assert.equal(propia.empresa_id, b.cuenta.id);
  assert.deepEqual(await detalle(a.token, parA.cliente_id, original.id), original);
});

test('vendedor propio asigna, retira y reactiva sin administrar el catálogo y no accede a clientes ajenos', async () => {
  const p = await iniciar('vendedor');
  const par = await preparar(p);
  const ajeno = { ...par, cliente_id: await crearCliente(p, false) };
  const fila = datos(await unico(p.token, alta(par)));
  rechazo(await unico(p.token, alta(ajeno)), 'NO_ENCONTRADO');
  assert.equal((await unico(p.token, operacion('eliminar', {}, fila.id, 1))).estado, 'ok');
  assert.equal((await unico(p.token, operacion('reactivar', {}, fila.id, 2))).estado, 'ok');
  await error(
    await pedir('POST', 'etiquetas', p.token, { nombre: 'No guardar' }),
    403,
    'SIN_PERMISO',
  );
});

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`${rol} no puede asignar, reactivar ni retirar asociaciones`, async () => {
    const p = await iniciar(rol);
    const par = await preparar(p);
    for (const r of await push(p.token, [
      alta(par),
      operacion('eliminar', {}, crearId(), 1),
      operacion('reactivar', {}, crearId(), 1),
    ]))
      rechazo(r, 'SIN_PERMISO');
    assert.equal((await contar(p.cuenta.id)).asociaciones, 0);
  });

test('respuestas con identidad canónica revalidan el padre oficial aunque se falsifique otro en el reenvío', async () => {
  const p = await iniciar('vendedor', 'todos');
  const par = await preparar(p);
  const propia = await crearCliente(p);
  const fila = datos(await unico(p.token, alta(par)));
  const op = alta(par);
  const canonica = await unico(p.token, op);
  assert.notEqual(op.entidad_id, fila.id);
  assert.equal(datos(canonica).id, fila.id);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='propios' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]);
    await cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [par.cliente_id]);
  });
  await error(
    await pedir('POST', 'sync/push', p.token, {
      operaciones: [{ ...op, datos: { ...par, cliente_id: propia } }],
    }),
    403,
    'SIN_PERMISO',
  );
  rechazo(await unico(p.token, operacion('eliminar', {}, fila.id, 1)), 'NO_ENCONTRADO');
});

for (const campo of ['eliminado_en', 'bloqueado_en', 'anonimizado_en'])
  test(`el padre con ${campo} impide altas, modificaciones y lectura histórica`, async () => {
    const p = await iniciar();
    const par = await preparar(p);
    const op = alta(par);
    const fila = datos(await unico(p.token, op));
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${campo}=now() WHERE id=$1`, [par.cliente_id]),
    );
    for (const r of await push(p.token, [
      alta(par),
      operacion('eliminar', {}, fila.id, 1),
      operacion('reactivar', {}, fila.id, 1),
    ]))
      rechazo(r, 'NO_ENCONTRADO');
    await error(
      await pedir('POST', 'sync/push', p.token, { operaciones: [op] }),
      403,
      'SIN_PERMISO',
    );
  });

test('etiqueta retirada impide asignar o reactivar pero permite retirar un vínculo conocido', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const asignacion = alta(par);
  const fila = datos(await unico(p.token, asignacion));
  assert.equal(
    (await pedir('DELETE', `etiquetas/${par.etiqueta_id}`, p.token, { version: 1 })).status,
    200,
  );
  rechazo(await unico(p.token, alta(par)), 'NO_ENCONTRADO');
  rechazo(await unico(p.token, operacion('reactivar', {}, fila.id, 1)), 'NO_ENCONTRADO');
  await error(
    await pedir('POST', 'sync/push', p.token, { operaciones: [asignacion] }),
    403,
    'SIN_PERMISO',
  );
  const eliminar = operacion('eliminar', {}, fila.id, 1);
  const baja = await unico(p.token, eliminar);
  assert.ok(datos(baja).eliminado_en);
  assert.deepEqual(await unico(p.token, eliminar), baja);
});

for (const restriccion of ['crm', 'vencida'])
  test(`respeta ${restriccion} para operaciones nuevas e históricas`, async () => {
    const p = await iniciar();
    const par = await preparar(p);
    const op = alta(par);
    const fila = datos(await unico(p.token, op));
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        restriccion === 'crm'
          ? "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1"
          : "UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1",
        [p.cuenta.id],
      ),
    );
    const code = restriccion === 'crm' ? 'CAPACIDAD_NO_DISPONIBLE' : 'SIN_PERMISO';
    for (const r of await push(p.token, [
      alta(par),
      operacion('eliminar', {}, fila.id, 1),
      operacion('reactivar', {}, fila.id, 1),
    ]))
      rechazo(r, code);
    await error(await pedir('POST', 'sync/push', p.token, { operaciones: [op] }), 403, code);
  });

test('esquemas estrictos y versiones del sobre rechazan la operación sin efectos parciales', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const fila = datos(await unico(p.token, alta(par)));
  const invalidas = [
    operacion('asignar', {}),
    { ...alta(par), base_version: 1 },
    operacion('eliminar', {}, fila.id),
    operacion('reactivar', {}, fila.id),
  ];
  for (const campo of [
    'id',
    'empresa_id',
    'creado_por',
    'actualizado_por',
    'version',
    'eliminado_en',
    'versiones_campos',
  ]) {
    invalidas.push(operacion('asignar', { ...par, [campo]: fila.id }));
    invalidas.push(operacion('reactivar', { [campo]: fila.id }, fila.id, 1));
    invalidas.push(operacion('eliminar', { [campo]: fila.id }, fila.id, 1));
  }
  for (const campo of ['cliente_id', 'etiqueta_id']) {
    invalidas.push(operacion('reactivar', { [campo]: crearId() }, fila.id, 1));
    invalidas.push(operacion('eliminar', { [campo]: crearId() }, fila.id, 1));
  }
  for (const r of await push(p.token, invalidas)) rechazo(r, 'VALIDACION');
  rechazo(
    await unico(p.token, { ...alta(par), tipo: 'cliente_etiqueta.actualizar' }),
    'ESTADO_INVALIDO',
  );
  for (const accion of /** @type {const} */ (['eliminar', 'reactivar']))
    rechazo(await unico(p.token, operacion(accion, {}, crearId(), 1)), 'NO_ENCONTRADO');
  assert.deepEqual(await detalle(p.token, par.cliente_id, fila.id), fila);
  assert.equal((await contar(p.cuenta.id)).auditorias, 1);
});

test('un lote crea cliente y etiqueta antes de asignar el par con sus identidades', async () => {
  const p = await iniciar();
  const par = { cliente_id: crearId(), etiqueta_id: crearId() };
  const op = alta(par);
  const resultados = await push(p.token, [
    {
      ...op,
      op_id: crearId(),
      entidad: 'cliente',
      entidad_id: par.cliente_id,
      tipo: 'cliente.crear',
      datos: { tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' },
    },
    {
      ...op,
      op_id: crearId(),
      entidad: 'etiqueta',
      entidad_id: par.etiqueta_id,
      tipo: 'etiqueta.crear',
      datos: { nombre: 'Etiqueta sintética' },
    },
    op,
  ]);
  assert.ok(resultados.every((r) => r.estado === 'ok'));
  assert.equal(datos(resultados[2]).id, op.entidad_id);
  assert.deepEqual(await detalle(p.token, par.cliente_id, op.entidad_id), datos(resultados[2]));
});

test('op_id incompatible revierte las operaciones previas del lote', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const op = alta(par);
  await unico(p.token, op);
  const antes = await contar(p.cuenta.id);
  await error(
    await pedir('POST', 'sync/push', p.token, {
      operaciones: [
        alta({ ...par, cliente_id: await crearCliente(p) }),
        { ...op, tipo: 'cliente_etiqueta.eliminar', datos: {}, base_version: 1 },
      ],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.deepEqual(await contar(p.cuenta.id), antes);
});

test('fallo de auditoría revierte cambios, versiones y resultados del lote completo', async () => {
  const p = await iniciar();
  const par = await preparar(p);
  const fila = datos(await unico(p.token, alta(par)));
  const otro = { ...par, cliente_id: await crearCliente(p) };
  const antes = await contar(p.cuenta.id);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  let llamadas = 0;
  bitacora.registrar = (...args) => {
    if (++llamadas === 2) throw new Error('Fallo sintético de auditoría.');
    return original.apply(bitacora, args);
  };
  try {
    const r = await pedir('POST', 'sync/push', p.token, {
      operaciones: [operacion('eliminar', {}, fila.id, 1), alta(otro)],
    });
    assert.equal(r.status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await contar(p.cuenta.id), antes);
  assert.deepEqual(await detalle(p.token, par.cliente_id, fila.id), fila);
});

/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {()=>Promise<Response>} solicitar @param {()=>Promise<unknown>} cambiar */
async function duranteEspera(p, solicitar, cambiar) {
  const limites = app.get(LimitesService);
  const original = limites.bloquearEmpresa;
  let avisar = () => {};
  const llegada = new Promise((resolve) => {
    avisar = () => resolve(true);
  });
  limites.bloquearEmpresa = () => {
    avisar();
    return original.call(limites);
  };
  let abierta = true;
  let reloj;
  await cliente.query('BEGIN');
  await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [p.cuenta.id]);
  await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
    `nucleo:cupos:${p.cuenta.id}`,
  ]);
  const solicitud = solicitar();
  try {
    assert.equal(
      await Promise.race([
        llegada,
        new Promise((resolve) => {
          reloj = setTimeout(() => resolve(false), 3000);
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

for (const cambio of ['responsable', 'suspension', 'capacidad'])
  test(`revalida ${cambio} después de esperar el bloqueo empresarial`, async () => {
    const p = await iniciar('vendedor');
    const par = await preparar(p);
    const r = await duranteEspera(
      p,
      () => pedir('POST', 'sync/push', p.token, { operaciones: [alta(par)] }),
      () =>
        cliente.query(
          cambio === 'responsable'
            ? 'UPDATE cliente SET responsable_id=NULL WHERE id=$1'
            : cambio === 'suspension'
              ? "UPDATE membresia SET estado='suspendida' WHERE id=$1"
              : "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1",
          [
            cambio === 'responsable'
              ? par.cliente_id
              : cambio === 'suspension'
                ? p.cuenta.membresia_id
                : p.cuenta.id,
          ],
        ),
    );
    if (cambio === 'suspension') await error(r, 401, 'NO_AUTENTICADO');
    else {
      assert.equal(r.status, 200);
      const resultado = syncPushRespuestaSchema.parse(await r.json()).resultados[0];
      assert.ok(resultado);
      rechazo(resultado, cambio === 'responsable' ? 'NO_ENCONTRADO' : 'CAPACIDAD_NO_DISPONIBLE');
    }
    assert.equal((await contar(p.cuenta.id)).asociaciones, 0);
  });
