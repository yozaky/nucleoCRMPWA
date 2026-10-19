import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente, iniciar, enEmpresa, pedir, error } from './etiquetas-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { crearId, etiquetaSchema, syncPushRespuestaSchema } from '../packages/shared/dist/index.js';

const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const { LimitesService } = requireApi('./dist/planes/limites.service.js');

/** @param {'crear'|'actualizar'|'eliminar'} accion @param {import('../packages/shared/dist/index.js').OperacionPush['datos']} datos @param {string} id @param {number|null} base @returns {import('../packages/shared/dist/index.js').OperacionPush} */
function operacion(accion, datos, id = crearId(), base = null) {
  return {
    op_id: crearId(),
    tipo: `etiqueta.${accion}`,
    entidad: 'etiqueta',
    entidad_id: id,
    base_version: base,
    datos,
    creada_en: '2026-01-01T00:00:00Z',
  };
}
/** @param {string} nombre */
function alta(nombre = ' Etiqueta sintética ') {
  return operacion('crear', { nombre, color: '#1B4965' });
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
/** @param {import('../packages/shared/dist/index.js').ResultadoSync} resultado */
function datos(resultado) {
  assert.ok('datos' in resultado);
  return etiquetaSchema.parse(resultado.datos);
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
    (SELECT count(*)::int FROM etiqueta WHERE empresa_id=$1) etiquetas,
    (SELECT count(*)::int FROM operacion_sync WHERE empresa_id=$1) operaciones,
    (SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='etiqueta') auditorias`,
          [empresa],
        )
      ).rows[0],
  );
}
/** @param {string} token @param {string} id */
async function detalle(token, id) {
  const r = await pedir('GET', `etiquetas/${id}`, token);
  assert.equal(r.status, 200);
  return etiquetaSchema.parse(await r.json());
}

test('reenvío conserva exactamente identidad, autoría y respuesta sin duplicados ni marcas internas', async () => {
  const p = await iniciar();
  const op = alta();
  const primera = await unico(p.token, op);
  assert.equal(primera.estado, 'ok');
  const fila = datos(primera);
  assert.equal(fila.id, op.entidad_id);
  assert.equal(fila.empresa_id, p.cuenta.id);
  assert.equal(fila.nombre, 'Etiqueta sintética');
  assert.equal(fila.color, '#1B4965');
  assert.equal(fila.creado_por, p.cuenta.membresia_id);
  assert.equal(fila.actualizado_por, p.cuenta.membresia_id);
  assert.equal(fila.version, 1);
  assert.equal(JSON.stringify(primera).includes('versiones_campos'), false);
  assert.deepEqual(
    await unico(p.token, { ...op, datos: { nombre: 'Otro nombre' }, base_version: 99 }),
    primera,
  );
  assert.deepEqual(await detalle(p.token, fila.id), fila);
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 1, auditorias: 1 });
  const auditorias = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT accion,cambios FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='etiqueta'",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(auditorias.rows, [{ accion: 'crear', cambios: null }]);
});

test('el mismo op_id concurrente escribe una sola etiqueta', async () => {
  const p = await iniciar();
  const op = alta();
  const [a, b] = await Promise.all([unico(p.token, op), unico(p.token, op)]);
  assert.deepEqual(a, b);
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 1, auditorias: 1 });
});

test('otra op_id sobre la misma identidad devuelve conflicto sin modificarla', async () => {
  const p = await iniciar();
  const op = alta();
  const [a, b] = await Promise.all([
    unico(p.token, op),
    unico(p.token, { ...op, op_id: crearId(), datos: { nombre: 'No sustituir' } }),
  ]);
  assert.deepEqual([a.estado, b.estado].sort(), ['conflicto', 'ok']);
  assert.deepEqual(datos(a), datos(b));
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 2, auditorias: 1 });
});

test('conflicto por campo conserva cambios REST y aplica color independiente sin usar el reloj local', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta()));
  const r = await pedir('PATCH', `etiquetas/${fila.id}`, p.token, {
    version: 1,
    nombre: 'Nombre del servidor',
  });
  assert.equal(r.status, 200);
  const op = {
    ...operacion('actualizar', { nombre: 'Nombre atrasado', color: null }, fila.id, 1),
    creada_en: '2099-01-01T00:00:00Z',
  };
  const resultado = await unico(p.token, op);
  assert.equal(resultado.estado, 'conflicto');
  const final = datos(resultado);
  assert.equal(final.nombre, 'Nombre del servidor');
  assert.equal(final.color, null);
  assert.equal(final.version, 3);
  assert.deepEqual(await unico(p.token, op), resultado);
  assert.deepEqual(await detalle(p.token, fila.id), final);
  await error(
    await pedir('PATCH', `etiquetas/${fila.id}`, p.token, { version: 2, color: '#123456' }),
    409,
    'VERSION_CONFLICT',
  );
});

test('ediciones concurrentes conservan campos distintos y avisan sobre el mismo campo', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta()));
  const distintos = await Promise.all([
    unico(p.token, operacion('actualizar', { nombre: 'Nombre actualizado' }, fila.id, 1)),
    unico(p.token, operacion('actualizar', { color: null }, fila.id, 1)),
  ]);
  assert.ok(distintos.every((r) => r.estado === 'ok'));
  const mismo = await Promise.all([
    unico(p.token, operacion('actualizar', { nombre: 'Nombre A' }, fila.id, 3)),
    unico(p.token, operacion('actualizar', { nombre: 'Nombre B' }, fila.id, 3)),
  ]);
  assert.deepEqual(mismo.map((r) => r.estado).sort(), ['conflicto', 'ok']);
  const final = await detalle(p.token, fila.id);
  assert.equal(final.color, null);
  assert.equal(final.version, 4);
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 5, auditorias: 4 });
});

test('valores equivalentes y conflictos sin campos aplicables no crean versión o auditoría', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta()));
  const editada = datos(
    await unico(p.token, operacion('actualizar', { nombre: 'Nuevo nombre' }, fila.id, 1)),
  );
  const igual = await unico(
    p.token,
    operacion('actualizar', { nombre: ' Nuevo nombre ', color: '#1B4965' }, fila.id, 1),
  );
  assert.equal(igual.estado, 'ok');
  assert.deepEqual(datos(igual), editada);
  const conflicto = await unico(
    p.token,
    operacion('actualizar', { nombre: 'Atrasado' }, fila.id, 1),
  );
  assert.equal(conflicto.estado, 'conflicto');
  assert.deepEqual(datos(conflicto), editada);
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 4, auditorias: 2 });
});

test('la baja atrasada gana, se repite sin cambios y nunca resucita la identidad', async () => {
  const p = await iniciar();
  const op = alta();
  const fila = datos(await unico(p.token, op));
  await unico(p.token, operacion('actualizar', { color: null }, fila.id, 1));
  const baja = await unico(p.token, operacion('eliminar', {}, fila.id, 1));
  assert.equal(baja.estado, 'ok');
  assert.ok(datos(baja).eliminado_en);
  assert.equal(datos(baja).version, 3);
  assert.deepEqual(datos(await unico(p.token, operacion('eliminar', {}, fila.id, 1))), datos(baja));
  const edicion = await unico(
    p.token,
    operacion('actualizar', { nombre: 'No resucitar' }, fila.id, 1),
  );
  assert.equal(edicion.estado, 'conflicto');
  assert.deepEqual(datos(edicion), datos(baja));
  const otraAlta = await unico(p.token, { ...op, op_id: crearId() });
  assert.equal(otraAlta.estado, 'conflicto');
  assert.deepEqual(datos(otraAlta), datos(baja));
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 6, auditorias: 3 });
});

test('una versión futura no actualiza ni retira la etiqueta', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta()));
  for (const op of [
    operacion('actualizar', { color: null }, fila.id, 99),
    operacion('eliminar', {}, fila.id, 99),
  ]) {
    const r = await unico(p.token, op);
    assert.equal(r.estado, 'conflicto');
    assert.deepEqual(datos(r), fila);
  }
  assert.equal((await contar(p.cuenta.id)).auditorias, 1);
});

test('los nombres se reservan después de retirar, se comparan exactamente y no abortan el lote', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta('Mayorista')));
  await unico(p.token, operacion('eliminar', {}, fila.id, 1));
  const resultados = await push(p.token, [
    alta(' Mayorista '),
    alta('mayorista'),
    alta('Otra etiqueta'),
  ]);
  const repetida = resultados[0];
  assert.ok(repetida);
  rechazo(repetida, 'ESTADO_INVALIDO');
  assert.deepEqual(
    resultados.slice(1).map((r) => r.estado),
    ['ok', 'ok'],
  );
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 3, operaciones: 5, auditorias: 4 });
});

test('renombrar con un nombre ocupado no guarda color y el rechazo repetido permanece inmutable', async () => {
  const p = await iniciar();
  const a = datos(await unico(p.token, alta('Nombre A')));
  const b = datos(await unico(p.token, alta('Nombre B')));
  const op = operacion('actualizar', { nombre: 'Nombre B', color: null }, a.id, 1);
  const r = await unico(p.token, op);
  rechazo(r, 'ESTADO_INVALIDO');
  assert.deepEqual(await detalle(p.token, a.id), a);
  await unico(p.token, operacion('actualizar', { nombre: 'Nombre C' }, b.id, 1));
  assert.deepEqual(await unico(p.token, op), r);
  assert.deepEqual(await detalle(p.token, a.id), a);
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 2, operaciones: 4, auditorias: 3 });
});

test('un nombre descartado por conflicto no impide guardar el campo independiente', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta('Nombre A')));
  await unico(p.token, alta('Nombre ocupado'));
  await unico(p.token, operacion('actualizar', { nombre: 'Nombre del servidor' }, fila.id, 1));
  const r = await unico(
    p.token,
    operacion('actualizar', { nombre: 'Nombre ocupado', color: null }, fila.id, 1),
  );
  assert.equal(r.estado, 'conflicto');
  assert.equal(datos(r).nombre, 'Nombre del servidor');
  assert.equal(datos(r).color, null);
  assert.equal(datos(r).version, 3);
});

test('REST y sync concurrentes reservan el mismo nombre una sola vez', async () => {
  const p = await iniciar();
  const [rest, sync] = await Promise.all([
    pedir('POST', 'etiquetas', p.token, { nombre: 'Nombre concurrente' }),
    unico(p.token, alta('Nombre concurrente')),
  ]);
  assert.ok(rest.status === 201 || rest.status === 409);
  if (rest.status === 201) rechazo(sync, 'ESTADO_INVALIDO');
  else assert.equal(sync.estado, 'ok');
  assert.deepEqual(await contar(p.cuenta.id), { etiquetas: 1, operaciones: 1, auditorias: 1 });
});

test('RLS aísla los datos y permite nombres e identidades iguales en empresas distintas', async () => {
  const a = await iniciar();
  const b = await iniciar();
  const op = alta();
  const fila = datos(await unico(a.token, op));
  for (const r of await push(b.token, [
    operacion('actualizar', { color: null }, fila.id, 1),
    operacion('eliminar', {}, fila.id, 1),
  ]))
    rechazo(r, 'NO_ENCONTRADO');
  const propia = await unico(b.token, op);
  assert.equal(propia.estado, 'ok');
  assert.equal(datos(propia).empresa_id, b.cuenta.id);
  assert.deepEqual(await detalle(a.token, fila.id), fila);
});

for (const rol of /** @type {const} */ (['vendedor', 'contador', 'caja_almacen']))
  test(`${rol} no administra el catálogo sin alcance todos y permiso de escritura`, async () => {
    const p = await iniciar(rol);
    for (const r of await push(p.token, [
      alta(),
      operacion('actualizar', { color: null }, crearId(), 1),
      operacion('eliminar', {}, crearId(), 1),
    ]))
      rechazo(r, 'SIN_PERMISO');
    assert.equal((await contar(p.cuenta.id)).etiquetas, 0);
  });

test('vendedor con todos escribe y perder el alcance impide nuevos cambios y respuestas históricas', async () => {
  const p = await iniciar('vendedor', 'todos');
  const op = alta();
  const fila = datos(await unico(p.token, op));
  assert.equal(
    (await unico(p.token, operacion('actualizar', { color: null }, fila.id, 1))).estado,
    'ok',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='propios' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]),
  );
  rechazo(await unico(p.token, alta('No guardar')), 'SIN_PERMISO');
  await error(await pedir('POST', 'sync/push', p.token, { operaciones: [op] }), 403, 'SIN_PERMISO');
});

for (const restriccion of ['crm', 'vencida'])
  test(`respeta ${restriccion} al crear, editar, eliminar y repetir`, async () => {
    const p = await iniciar();
    const op = alta();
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
      alta('No guardar'),
      operacion('actualizar', { color: null }, fila.id, 1),
      operacion('eliminar', {}, fila.id, 1),
    ]))
      rechazo(r, code);
    await error(await pedir('POST', 'sync/push', p.token, { operaciones: [op] }), 403, code);
  });

test('esquemas estrictos rechazan cuerpos, metadatos, colores y versiones inválidos', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta()));
  const invalidas = [
    operacion('crear', { color: null }),
    { ...alta('Otro nombre'), base_version: 1 },
    operacion('actualizar', { nombre: 'Cambio' }, fila.id),
    operacion('actualizar', {}, fila.id, 1),
    operacion('eliminar', {}, fila.id),
    operacion('eliminar', { version: 1 }, fila.id, 1),
    operacion('actualizar', { color: '#fff' }, fila.id, 1),
    operacion('actualizar', { nombre: ' ' }, fila.id, 1),
  ];
  for (const campo of [
    'id',
    'empresa_id',
    'cliente_id',
    'creado_por',
    'actualizado_por',
    'versiones_campos',
    'eliminado_en',
    'version',
  ]) {
    invalidas.push(operacion('crear', { nombre: 'No guardar', [campo]: fila.id }));
    invalidas.push(operacion('actualizar', { nombre: 'Cambio', [campo]: fila.id }, fila.id, 1));
  }
  for (const r of await push(p.token, invalidas)) rechazo(r, 'VALIDACION');
  rechazo(await unico(p.token, { ...alta(), tipo: 'etiqueta.mover' }), 'ESTADO_INVALIDO');
  assert.deepEqual(await detalle(p.token, fila.id), fila);
});

test('reutilizar op_id para otra acción revierte las operaciones previas del lote', async () => {
  const p = await iniciar();
  const op = alta();
  await unico(p.token, op);
  const antes = await contar(p.cuenta.id);
  await error(
    await pedir('POST', 'sync/push', p.token, {
      operaciones: [
        alta('No confirmar'),
        { ...op, tipo: 'etiqueta.eliminar', datos: {}, base_version: 1 },
      ],
    }),
    409,
    'ESTADO_INVALIDO',
  );
  assert.deepEqual(await contar(p.cuenta.id), antes);
});

test('un fallo de auditoría revierte también respuestas y operaciones anteriores', async () => {
  const p = await iniciar();
  const fila = datos(await unico(p.token, alta()));
  const antes = await contar(p.cuenta.id);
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
        await pedir('POST', 'sync/push', p.token, {
          operaciones: [operacion('actualizar', { color: null }, fila.id, 1), alta('No confirmar')],
        })
      ).status,
      500,
    );
  } finally {
    bitacora.registrar = original;
  }
  assert.deepEqual(await contar(p.cuenta.id), antes);
  assert.deepEqual(await detalle(p.token, fila.id), fila);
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

for (const cambio of ['alcance', 'suspension', 'capacidad'])
  test(`revalida ${cambio} después de esperar el bloqueo empresarial`, async () => {
    const p = await iniciar('vendedor', 'todos');
    const r = await duranteEspera(
      p,
      () => pedir('POST', 'sync/push', p.token, { operaciones: [alta()] }),
      () =>
        cliente.query(
          cambio === 'alcance'
            ? "UPDATE membresia SET alcance_datos='propios' WHERE id=$1"
            : cambio === 'suspension'
              ? "UPDATE membresia SET estado='suspendida' WHERE id=$1"
              : "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','crm',0 FROM suscripcion WHERE empresa_id=$1",
          [cambio === 'capacidad' ? p.cuenta.id : p.cuenta.membresia_id],
        ),
    );
    if (cambio === 'suspension') await error(r, 401, 'NO_AUTENTICADO');
    else {
      assert.equal(r.status, 200);
      const resultado = syncPushRespuestaSchema.parse(await r.json()).resultados[0];
      assert.ok(resultado);
      rechazo(resultado, cambio === 'alcance' ? 'SIN_PERMISO' : 'CAPACIDAD_NO_DISPONIBLE');
    }
    assert.equal((await contar(p.cuenta.id)).etiquetas, 0);
  });
