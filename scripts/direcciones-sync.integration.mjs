import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  app,
  cliente,
  iniciar,
  enEmpresa,
  crearCliente,
  pedir,
  error,
} from './etiquetas-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import {
  crearId,
  direccionSchema,
  syncPushRespuestaSchema,
} from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');

/** @param {'crear'|'actualizar'|'eliminar'} accion @param {import('../packages/shared/dist/index.js').OperacionPush['datos']} datos @param {string} id @param {number|null} base @returns {import('../packages/shared/dist/index.js').OperacionPush} */
function operacion(accion, datos, id = crearId(), base = null) {
  return {
    op_id: crearId(),
    tipo: `direccion.${accion}`,
    entidad: 'direccion',
    entidad_id: id,
    base_version: base,
    datos,
    creada_en: '2026-01-01T00:00:00Z',
  };
}
/** @param {string} cliente_id */
function alta(cliente_id) {
  return operacion('crear', {
    cliente_id,
    tipo: 'fiscal',
    calle: ' Calle sintética ',
    cp: '01234',
    num_exterior: 'S/N',
    num_interior: '01-A',
    referencias: 'Referencia sintética',
  });
}
/** @param {string} token @param {import('../packages/shared/dist/index.js').OperacionPush[]} operaciones */
async function push(token, operaciones) {
  const respuesta = await pedir('POST', 'sync/push', token, { operaciones });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  return syncPushRespuestaSchema.parse(await respuesta.json()).resultados;
}
/** @param {string} token @param {import('../packages/shared/dist/index.js').OperacionPush} op */
async function unico(token, op) {
  const resultados = await push(token, [op]);
  assert.equal(resultados.length, 1);
  const resultado = resultados[0];
  assert.ok(resultado);
  return resultado;
}
/** @param {import('../packages/shared/dist/index.js').ResultadoSync} resultado */
function datos(resultado) {
  assert.notEqual(resultado.estado, 'rechazada');
  assert.ok('datos' in resultado);
  return direccionSchema.parse(resultado.datos);
}
/** @param {import('../packages/shared/dist/index.js').ResultadoSync} resultado @param {string} code */
function rechazo(resultado, code) {
  assert.equal(resultado.estado, 'rechazada');
  assert.ok('code' in resultado);
  assert.equal(resultado.code, code);
  assert.equal('datos' in resultado, false);
}
/** @param {string} empresa */
function contar(empresa) {
  return enEmpresa(
    empresa,
    async () =>
      (
        await cliente.query(
          `SELECT
    (SELECT count(*)::int FROM direccion WHERE empresa_id=$1) direcciones,
    (SELECT count(*)::int FROM operacion_sync WHERE empresa_id=$1) operaciones,
    (SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='direccion') auditorias`,
          [empresa],
        )
      ).rows[0],
  );
}

test('el alta conserva identidad, cp, números textuales y auditoría al repetirse sin filtrar metadatos', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  const op = alta(padre);
  const primera = await unico(usuario.token, op);
  assert.equal(primera.estado, 'ok');
  const fila = datos(primera);
  assert.equal(fila.id, op.entidad_id);
  assert.equal(fila.cliente_id, padre);
  assert.equal(fila.empresa_id, usuario.cuenta.id);
  assert.equal(fila.creado_por, usuario.cuenta.membresia_id);
  assert.equal(fila.actualizado_por, usuario.cuenta.membresia_id);
  assert.equal(fila.tipo, 'fiscal');
  assert.equal(fila.calle, 'Calle sintética');
  assert.equal(fila.cp, '01234');
  assert.equal(fila.num_exterior, 'S/N');
  assert.equal(fila.num_interior, '01-A');
  assert.equal(fila.colonia, null);
  assert.equal(fila.version, 1);
  assert.equal(JSON.stringify(primera).includes('versiones_campos'), false);
  assert.deepEqual(
    await unico(usuario.token, { ...op, datos: { cliente_id: crearId() }, base_version: 90 }),
    primera,
  );
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 1,
    operaciones: 1,
    auditorias: 1,
  });
  const lectura = await pedir('GET', `clientes/${padre}/direcciones/${fila.id}`, usuario.token);
  assert.equal(lectura.status, 200);
  assert.deepEqual(direccionSchema.parse(await lectura.json()), fila);
  const auditoria = await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      "SELECT row_to_json(b)::text texto FROM bitacora_auditoria b WHERE empresa_id=$1 AND entidad_tipo='direccion'",
      [usuario.cuenta.id],
    ),
  );
  assert.equal(JSON.stringify(auditoria.rows).includes('Calle sintética'), false);
  assert.equal(JSON.stringify(auditoria.rows).includes('Referencia sintética'), false);
});

test('dos envíos concurrentes del mismo op_id crean una sola dirección', async () => {
  const usuario = await iniciar();
  const op = alta(await crearCliente(usuario));
  const [a, b] = await Promise.all([unico(usuario.token, op), unico(usuario.token, op)]);
  assert.deepEqual(a, b);
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 1,
    operaciones: 1,
    auditorias: 1,
  });
});

test('un lote crea cliente, contacto y varias direcciones del mismo tipo sin duplicar al reenviar', async () => {
  const usuario = await iniciar();
  const padre = crearId();
  /** @type {import('../packages/shared/dist/index.js').OperacionPush} */
  const clienteOp = {
    ...alta(padre),
    entidad: 'cliente',
    entidad_id: padre,
    tipo: 'cliente.crear',
    datos: { tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' },
  };
  /** @type {import('../packages/shared/dist/index.js').OperacionPush} */
  const contactoOp = {
    ...alta(padre),
    entidad: 'contacto',
    tipo: 'contacto.crear',
    datos: { cliente_id: padre, nombre: 'Contacto sintético', es_principal: false },
  };
  const operaciones = [clienteOp, contactoOp, alta(padre), alta(padre)];
  const resultados = await push(usuario.token, operaciones);
  assert.deepEqual(
    resultados.map((r) => r.estado),
    ['ok', 'ok', 'ok', 'ok'],
  );
  assert.deepEqual(await push(usuario.token, operaciones), resultados);
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 2,
    operaciones: 4,
    auditorias: 2,
  });
});

test('el conflicto aplica campos independientes y respeta los campos REST sin usar el reloj local', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  const fila = datos(await unico(usuario.token, alta(padre)));
  const rest = await pedir('PATCH', `clientes/${padre}/direcciones/${fila.id}`, usuario.token, {
    version: 1,
    calle: 'Calle del servidor',
  });
  assert.equal(rest.status, 200);
  const op = {
    ...operacion(
      'actualizar',
      { calle: 'Calle atrasada', colonia: 'Colonia sintética', cp: null },
      fila.id,
      1,
    ),
    creada_en: '2099-01-01T00:00:00Z',
  };
  const resultado = await unico(usuario.token, op);
  assert.equal(resultado.estado, 'conflicto');
  const final = datos(resultado);
  assert.equal(final.calle, 'Calle del servidor');
  assert.equal(final.colonia, 'Colonia sintética');
  assert.equal(final.cp, null);
  assert.equal(final.version, 3);
  assert.equal(final.creado_en, fila.creado_en);
  assert.deepEqual(await unico(usuario.token, op), resultado);
  const conflicto = await unico(
    usuario.token,
    operacion('actualizar', { calle: 'Otra calle' }, fila.id, 1),
  );
  assert.equal(conflicto.estado, 'conflicto');
  assert.deepEqual(datos(conflicto), final);
  const igual = await unico(
    usuario.token,
    operacion(
      'actualizar',
      { calle: ' Calle del servidor ', num_exterior: 'S/N', num_interior: '01-A', tipo: 'fiscal' },
      fila.id,
      1,
    ),
  );
  assert.equal(igual.estado, 'ok');
  assert.deepEqual(datos(igual), final);
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 1,
    operaciones: 4,
    auditorias: 3,
  });
  await error(
    await pedir('PATCH', `clientes/${padre}/direcciones/${fila.id}`, usuario.token, {
      version: 2,
      referencias: 'No confirmar',
    }),
    409,
    'VERSION_CONFLICT',
  );
});

test('las ediciones concurrentes conservan campos distintos y detectan cambios al mismo campo', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  const fila = datos(await unico(usuario.token, alta(padre)));
  const distintos = await Promise.all([
    unico(usuario.token, operacion('actualizar', { colonia: 'Colonia sintética' }, fila.id, 1)),
    unico(usuario.token, operacion('actualizar', { tipo: 'entrega' }, fila.id, 1)),
  ]);
  assert.ok(distintos.every((r) => r.estado === 'ok'));
  const mismo = await Promise.all([
    unico(usuario.token, operacion('actualizar', { calle: 'Calle A' }, fila.id, 3)),
    unico(usuario.token, operacion('actualizar', { calle: 'Calle B' }, fila.id, 3)),
  ]);
  assert.deepEqual(mismo.map((r) => r.estado).sort(), ['conflicto', 'ok']);
  const lectura = await pedir('GET', `clientes/${padre}/direcciones/${fila.id}`, usuario.token);
  const final = direccionSchema.parse(await lectura.json());
  assert.equal(final.colonia, 'Colonia sintética');
  assert.equal(final.tipo, 'entrega');
  assert.equal(final.version, 4);
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 1,
    operaciones: 5,
    auditorias: 4,
  });
});

test('todos los opcionales se pueden limpiar con null y las marcas conservan campos sin editar', async () => {
  const usuario = await iniciar();
  const fila = datos(await unico(usuario.token, alta(await crearCliente(usuario))));
  const cambios = {
    num_exterior: null,
    num_interior: null,
    colonia: null,
    municipio: null,
    estado: null,
    cp: null,
    referencias: null,
  };
  const resultado = await unico(usuario.token, operacion('actualizar', cambios, fila.id, 1));
  assert.equal(resultado.estado, 'ok');
  const final = datos(resultado);
  for (const campo of /** @type {const} */ ([
    'num_exterior',
    'num_interior',
    'colonia',
    'municipio',
    'estado',
    'cp',
    'referencias',
  ]))
    assert.equal(final[campo], null);
  assert.equal(final.version, 2);
  const diferente = await unico(
    usuario.token,
    operacion('actualizar', { calle: 'Calle posterior', cp: '54321' }, fila.id, 1),
  );
  assert.equal(diferente.estado, 'conflicto');
  assert.equal(datos(diferente).calle, 'Calle posterior');
  assert.equal(datos(diferente).cp, null);
  assert.equal(datos(diferente).version, 3);
});

test('una baja atrasada gana sobre una edición, se repite sin cambios y nunca resucita la dirección', async () => {
  const usuario = await iniciar();
  const op = alta(await crearCliente(usuario));
  const fila = datos(await unico(usuario.token, op));
  await unico(usuario.token, operacion('actualizar', { colonia: 'Colonia sintética' }, fila.id, 1));
  const baja = await unico(usuario.token, operacion('eliminar', {}, fila.id, 1));
  assert.equal(baja.estado, 'ok');
  assert.ok(datos(baja).eliminado_en);
  assert.equal(datos(baja).version, 3);
  assert.deepEqual(
    datos(await unico(usuario.token, operacion('eliminar', {}, fila.id, 1))),
    datos(baja),
  );
  const edicion = await unico(
    usuario.token,
    operacion('actualizar', { calle: 'No resucitar' }, fila.id, 1),
  );
  assert.equal(edicion.estado, 'conflicto');
  assert.deepEqual(datos(edicion), datos(baja));
  const otraAlta = await unico(usuario.token, { ...op, op_id: crearId() });
  assert.equal(otraAlta.estado, 'conflicto');
  assert.deepEqual(datos(otraAlta), datos(baja));
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 1,
    operaciones: 6,
    auditorias: 3,
  });
});

test('una versión futura no actualiza ni borra una dirección', async () => {
  const usuario = await iniciar();
  const fila = datos(await unico(usuario.token, alta(await crearCliente(usuario))));
  for (const op of [
    operacion('actualizar', { calle: 'Futuro' }, fila.id, 9),
    operacion('eliminar', {}, fila.id, 9),
  ]) {
    const resultado = await unico(usuario.token, op);
    assert.equal(resultado.estado, 'conflicto');
    assert.deepEqual(datos(resultado), fila);
  }
  assert.equal((await contar(usuario.cuenta.id)).auditorias, 1);
});

test('con treinta clientes Gratis admite direcciones y rechaza el cliente número treinta y uno', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre) SELECT $1,'persona','Cliente sintético '||n FROM generate_series(1,29) n",
      [usuario.cuenta.id],
    ),
  );
  /** @type {import('../packages/shared/dist/index.js').OperacionPush} */
  const exceso = {
    ...alta(padre),
    entidad: 'cliente',
    tipo: 'cliente.crear',
    datos: { tipo: 'persona', nombre: 'Sin cupo', ciclo: 'cliente' },
  };
  const resultados = await push(usuario.token, [alta(padre), exceso, alta(padre)]);
  assert.deepEqual(
    resultados.map((r) => r.estado),
    ['ok', 'rechazada', 'ok'],
  );
  const limite = resultados[1];
  assert.ok(limite);
  rechazo(limite, 'LIMITE_DEL_PLAN');
  assert.deepEqual(await contar(usuario.cuenta.id), {
    direcciones: 2,
    operaciones: 3,
    auditorias: 2,
  });
});

test('los contratos rechazan campos privados, traslado, números inválidos y versiones incorrectas', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  const fila = datos(await unico(usuario.token, alta(padre)));
  const invalidas = [
    operacion('crear', { calle: 'Sin padre', tipo: 'entrega' }),
    { ...alta(padre), base_version: 1 },
    operacion('actualizar', { calle: 'Sin versión' }, fila.id),
    operacion('actualizar', {}, fila.id, 1),
    operacion('eliminar', {}, fila.id),
    operacion('eliminar', { version: 1 }, fila.id, 1),
  ];
  for (const campo of [
    'cliente_id',
    'empresa_id',
    'creado_por',
    'actualizado_por',
    'eliminado_en',
    'versiones_campos',
    'version',
  ]) {
    invalidas.push(operacion('actualizar', { calle: 'Cambio', [campo]: padre }, fila.id, 1));
    if (campo !== 'cliente_id')
      invalidas.push({ ...alta(padre), datos: { ...alta(padre).datos, [campo]: padre } });
  }
  for (const campos of [
    { cp: 1234 },
    { cp: '1234' },
    { cp: '01A34' },
    { num_exterior: 15 },
    { num_interior: 1 },
    { tipo: 'otro' },
  ]) {
    invalidas.push(operacion('actualizar', campos, fila.id, 1));
    invalidas.push({ ...alta(padre), datos: { ...alta(padre).datos, ...campos } });
  }
  for (const resultado of await push(usuario.token, invalidas)) rechazo(resultado, 'VALIDACION');
  rechazo(
    await unico(usuario.token, { ...alta(padre), tipo: 'direccion.mover' }),
    'ESTADO_INVALIDO',
  );
  assert.equal((await contar(usuario.cuenta.id)).auditorias, 1);
});

test('aislamiento entre empresas y colisión bajo otro padre no filtran direcciones ni abortan el lote', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const padreA = await crearCliente(a);
  const padreB = await crearCliente(b);
  const fila = datos(await unico(a.token, alta(padreA)));
  const resultados = await push(b.token, [
    alta(padreA),
    operacion('actualizar', { calle: 'Ajeno' }, fila.id, 1),
    operacion('eliminar', {}, fila.id, 1),
    alta(padreB),
  ]);
  for (const resultado of resultados.slice(0, 3)) rechazo(resultado, 'NO_ENCONTRADO');
  assert.equal(resultados.at(-1)?.estado, 'ok');
  const otroPadre = await crearCliente(a);
  rechazo(await unico(a.token, { ...alta(otroPadre), entidad_id: fila.id }), 'NO_ENCONTRADO');
  const duplicada = await unico(a.token, { ...alta(padreA), entidad_id: fila.id });
  assert.equal(duplicada.estado, 'conflicto');
  assert.deepEqual(datos(duplicada), fila);
});

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`${rol} no escribe direcciones por push`, async () => {
    const usuario = await iniciar(rol);
    const padre = await crearCliente(usuario);
    for (const resultado of await push(usuario.token, [
      alta(padre),
      operacion('actualizar', { calle: 'No guardar' }, crearId(), 1),
      operacion('eliminar', {}, crearId(), 1),
    ]))
      rechazo(resultado, 'SIN_PERMISO');
    assert.equal((await contar(usuario.cuenta.id)).direcciones, 0);
  });

test('vendedor propio crea y edita solo sus direcciones y no usa un alta para mover una identidad ajena', async () => {
  const usuario = await iniciar('vendedor');
  const propio = await crearCliente(usuario);
  const ajeno = await crearCliente(usuario, false);
  const fila = datos(await unico(usuario.token, alta(propio)));
  assert.equal(
    (await unico(usuario.token, operacion('actualizar', { colonia: 'Compras' }, fila.id, 1)))
      .estado,
    'ok',
  );
  rechazo(await unico(usuario.token, alta(ajeno)), 'NO_ENCONTRADO');
  const oculto = await enEmpresa(
    usuario.cuenta.id,
    async () =>
      (
        await cliente.query(
          "INSERT INTO direccion(empresa_id,cliente_id,tipo,calle) VALUES($1,$2,'entrega','Calle privada sintética') RETURNING id::text",
          [usuario.cuenta.id, ajeno],
        )
      ).rows[0].id,
  );
  rechazo(
    await unico(usuario.token, operacion('actualizar', { calle: 'No guardar' }, oculto, 1)),
    'NO_ENCONTRADO',
  );
  rechazo(await unico(usuario.token, { ...alta(propio), entidad_id: oculto }), 'NO_ENCONTRADO');
});

for (const estado of ['eliminado_en', 'bloqueado_en', 'anonimizado_en'])
  test(`un padre con ${estado} bloquea nuevas operaciones y respuestas históricas`, async () => {
    const usuario = await iniciar();
    const padre = await crearCliente(usuario);
    const op = alta(padre);
    const fila = datos(await unico(usuario.token, op));
    await enEmpresa(usuario.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${estado}=now() WHERE id=$1`, [padre]),
    );
    for (const resultado of await push(usuario.token, [
      alta(padre),
      operacion('actualizar', { calle: 'No guardar' }, fila.id, 1),
      operacion('eliminar', {}, fila.id, 1),
    ]))
      rechazo(resultado, 'NO_ENCONTRADO');
    await error(
      await pedir('POST', 'sync/push', usuario.token, {
        operaciones: [{ ...op, datos: { cliente_id: await crearCliente(usuario) } }],
      }),
      403,
      'SIN_PERMISO',
    );
    assert.equal((await contar(usuario.cuenta.id)).auditorias, 1);
  });

test('perder el alcance impide repetir una respuesta guardada aunque se falsifique el padre reenviado', async () => {
  const usuario = await iniciar('vendedor');
  const padre = await crearCliente(usuario);
  const op = alta(padre);
  await unico(usuario.token, op);
  await enEmpresa(usuario.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [padre]),
  );
  await error(
    await pedir('POST', 'sync/push', usuario.token, {
      operaciones: [{ ...op, datos: { cliente_id: await crearCliente(usuario) } }],
    }),
    403,
    'SIN_PERMISO',
  );
});

for (const restriccion of ['crm', 'vencida'])
  test(`respeta ${restriccion} al crear, editar, borrar y repetir`, async () => {
    const usuario = await iniciar();
    const padre = await crearCliente(usuario);
    const op = alta(padre);
    const fila = datos(await unico(usuario.token, op));
    await enEmpresa(usuario.cuenta.id, () =>
      cliente.query(
        restriccion === 'crm'
          ? "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1"
          : "UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1",
        [usuario.cuenta.id],
      ),
    );
    const code = restriccion === 'crm' ? 'CAPACIDAD_NO_DISPONIBLE' : 'SIN_PERMISO';
    for (const resultado of await push(usuario.token, [
      alta(padre),
      operacion('actualizar', { colonia: 'No guardar' }, fila.id, 1),
      operacion('eliminar', {}, fila.id, 1),
    ]))
      rechazo(resultado, code);
    await error(await pedir('POST', 'sync/push', usuario.token, { operaciones: [op] }), 403, code);
    assert.equal((await contar(usuario.cuenta.id)).auditorias, 1);
  });

test('una clave reutilizada para otra acción revierte también el alta anterior del lote', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  const op = alta(padre);
  await unico(usuario.token, op);
  const antes = await contar(usuario.cuenta.id);
  await error(
    await pedir('POST', 'sync/push', usuario.token, {
      operaciones: [alta(padre), { ...op, tipo: 'direccion.eliminar', datos: {}, base_version: 1 }],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.deepEqual(await contar(usuario.cuenta.id), antes);
});

test('un fallo de auditoría revierte direcciones, operaciones y cambios previos del lote', async () => {
  const usuario = await iniciar();
  const padre = await crearCliente(usuario);
  const fila = datos(await unico(usuario.token, alta(padre)));
  const antes = await contar(usuario.cuenta.id);
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  let llamadas = 0;
  bitacora.registrar = (...args) => {
    if (++llamadas === 2) throw new Error('Fallo sintético de auditoría.');
    return original.apply(bitacora, args);
  };
  try {
    assert.equal(
      (
        await pedir('POST', 'sync/push', usuario.token, {
          operaciones: [
            operacion('actualizar', { calle: 'No confirmar' }, fila.id, 1),
            alta(padre),
          ],
        })
      ).status,
      500,
    );
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await contar(usuario.cuenta.id), antes);
  const r = await pedir('GET', `clientes/${padre}/direcciones/${fila.id}`, usuario.token);
  assert.deepEqual(direccionSchema.parse(await r.json()), fila);
});

/** @param {Awaited<ReturnType<typeof iniciar>>} usuario @param {()=>Promise<Response>} solicitar @param {()=>Promise<unknown>} cambiar */
async function duranteEspera(usuario, solicitar, cambiar) {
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
  await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [usuario.cuenta.id]);
  await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [
    `nucleo:cupos:${usuario.cuenta.id}`,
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

for (const cambio of ['baja', 'reasignacion', 'suspension'])
  test(`push revalida ${cambio} durante la espera del bloqueo`, async () => {
    const usuario = await iniciar('vendedor');
    const padre = await crearCliente(usuario);
    const op = alta(padre);
    const r = await duranteEspera(
      usuario,
      () => pedir('POST', 'sync/push', usuario.token, { operaciones: [op] }),
      () =>
        cliente.query(
          cambio === 'baja'
            ? 'UPDATE cliente SET eliminado_en=now() WHERE id=$1'
            : cambio === 'reasignacion'
              ? 'UPDATE cliente SET responsable_id=NULL WHERE id=$1'
              : "UPDATE membresia SET estado='suspendida' WHERE id=$1",
          [cambio === 'suspension' ? usuario.cuenta.membresia_id : padre],
        ),
    );
    if (cambio === 'suspension') await error(r, 401, 'NO_AUTENTICADO');
    else {
      assert.equal(r.status, 200);
      const resultado = syncPushRespuestaSchema.parse(await r.json()).resultados[0];
      assert.ok(resultado);
      rechazo(resultado, 'NO_ENCONTRADO');
    }
    assert.equal((await contar(usuario.cuenta.id)).direcciones, 0);
  });
