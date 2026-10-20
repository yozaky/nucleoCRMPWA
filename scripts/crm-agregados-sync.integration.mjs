import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error, oportunidad, descargar } from './crm-fixture.mjs';
import { operacion, unico, push, rechazo } from './crm-sync-fixture.mjs';
import { crearId, tareaSchema, actividadSchema } from '../packages/shared/dist/index.js';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
function lote() {
  const c = crearId();
  return [
    operacion(
      'cliente',
      'crear',
      { tipo: 'persona', nombre: 'Cliente local', ciclo: 'prospecto', acepta_contacto: true },
      c,
    ),
    operacion('nota', 'crear', { cliente_id: c, contenido: 'Nota local', fijada: false }),
    operacion('tarea', 'crear', { cliente_id: c, titulo: 'Llamar', prioridad: 'media' }),
    operacion('actividad', 'crear', {
      cliente_id: c,
      tipo: 'llamada',
      resumen: 'Seguimiento local',
    }),
  ];
}
test('sync CRM: lote de cuatro entidades conserva IDs, se repite y llega al bootstrap', async () => {
  const p = await iniciar();
  const operaciones = lote();
  const r = await push(p.token, operaciones);
  assert.deepEqual(
    r.map((f) => f.estado),
    ['ok', 'ok', 'ok', 'ok'],
  );
  assert.deepEqual(await push(p.token, operaciones), r);
  assert.ok(r[2] && 'datos' in r[2]);
  const t = tareaSchema.parse(r[2].datos);
  assert.equal(t.asignada_a, p.cuenta.membresia_id);
  assert.equal(t.estado, 'pendiente');
  assert.equal(t.origen_tipo, 'manual');
  assert.ok(r[3] && 'datos' in r[3]);
  const a = actividadSchema.parse(r[3].datos);
  assert.equal(a.autor_id, p.cuenta.membresia_id);
  assert.equal(a.ref_id, null);
  assert.ok(a.ocurrio_en > '2026-01-01T00:00:00Z');
  const d = await descargar(p.token);
  for (const op of operaciones)
    assert.ok(d.cambios.some((f) => f.id === op.entidad_id && f.accion === 'upsert'));
  await enEmpresa(p.cuenta.id, async () => {
    for (const op of operaciones) {
      const tabla = op.entidad;
      assert.ok(['cliente', 'nota', 'tarea', 'actividad'].includes(tabla));
      assert.equal(
        (await cliente.query(`SELECT id FROM ${tabla} WHERE id=$1`, [op.entidad_id])).rowCount,
        1,
      );
    }
    assert.equal(
      (
        await cliente.query('SELECT id FROM bitacora_auditoria WHERE entidad_id=ANY($1::uuid[])', [
          operaciones.map((o) => o.entidad_id),
        ])
      ).rowCount,
      4,
    );
  });
});
test('sync CRM: una falla de auditoría revierte todo el lote y permite reintento íntegro', async () => {
  const p = await iniciar();
  const ops = lote();
  const bitacora = app.get(BitacoraService);
  const original = bitacora.registrar;
  bitacora.registrar = (evento, ...args) => {
    if (evento.entidad_tipo === 'tarea')
      throw new Error('Falla sintética después de cliente y nota.');
    return original.call(bitacora, evento, ...args);
  };
  try {
    assert.equal((await pedir('POST', 'sync/push', p.token, { operaciones: ops })).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  await enEmpresa(p.cuenta.id, async () => {
    for (const op of ops)
      assert.equal(
        (await cliente.query(`SELECT id FROM ${op.entidad} WHERE id=$1`, [op.entidad_id])).rowCount,
        0,
      );
    assert.equal(
      (
        await cliente.query('SELECT op_id FROM operacion_sync WHERE op_id=ANY($1::uuid[])', [
          ops.map((o) => o.op_id),
        ])
      ).rowCount,
      0,
    );
  });
  assert.ok((await push(p.token, ops)).every((r) => r.estado === 'ok'));
});
test('sync agregados: cambios, completar y campos del servidor no se aceptan', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const tarea = operacion('tarea', 'crear', { cliente_id: c, titulo: 'Local', prioridad: 'media' });
  const act = operacion('actividad', 'crear', {
    cliente_id: c,
    tipo: 'visita',
    resumen: 'Visita local',
  });
  await push(p.token, [tarea, act]);
  for (const e of /** @type {const} */ (['tarea', 'actividad']))
    for (const accion of ['actualizar', 'completar', 'eliminar'])
      rechazo(
        await unico(
          p.token,
          operacion(e, accion, {}, e === 'tarea' ? tarea.entidad_id : act.entidad_id, 1),
        ),
        'ESTADO_INVALIDO',
      );
  rechazo(
    await unico(
      p.token,
      operacion('tarea', 'crear', {
        cliente_id: c,
        titulo: 'No',
        prioridad: 'media',
        estado: 'hecha',
      }),
    ),
    'VALIDACION',
  );
  rechazo(
    await unico(
      p.token,
      operacion('actividad', 'crear', { cliente_id: c, tipo: 'cambio_etapa', resumen: 'No' }),
    ),
    'VALIDACION',
  );
  rechazo(
    await unico(
      p.token,
      operacion('actividad', 'crear', {
        cliente_id: c,
        tipo: 'llamada',
        resumen: 'No',
        autor_id: crearId(),
      }),
    ),
    'VALIDACION',
  );
});
test('sync actividad: una identidad automática no revela su evento al intentar crear una manual', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const { fila, etapas } = await oportunidad(p, c);
  const e = etapas.find((e) => e.tipo === 'abierta' && e.id !== fila.etapa_id);
  assert.ok(e);
  await pedir('POST', `oportunidades/${fila.id}/mover`, p.token, { version: 1, etapa_id: e.id });
  const id = await enEmpresa(
    p.cuenta.id,
    async () =>
      (await cliente.query('SELECT id FROM actividad WHERE ref_id=$1', [fila.id])).rows[0].id,
  );
  rechazo(
    await unico(
      p.token,
      operacion('actividad', 'crear', { cliente_id: c, tipo: 'llamada', resumen: 'No' }, id),
    ),
    'NO_ENCONTRADO',
  );
});
test('sync agregados: identidades existentes devuelven conflicto sin sobrescribir', async () => {
  const p = await iniciar();
  const c = await padre(p);
  for (const entidad of /** @type {const} */ (['tarea', 'actividad'])) {
    const e =
      entidad === 'tarea'
        ? { titulo: 'Original', prioridad: 'media' }
        : { tipo: 'correo', resumen: 'Original' };
    const op = operacion(entidad, 'crear', { cliente_id: c, ...e });
    const r = await unico(p.token, op);
    assert.equal(r.estado, 'ok');
    const colision = await unico(p.token, { ...op, op_id: crearId() });
    assert.equal(colision.estado, 'conflicto');
    assert.ok('datos' in r && 'datos' in colision);
    assert.deepEqual(colision.datos, r.datos);
  }
});
test('sync agregados: empresas ajenas y reasignación revocan acceso incluso al reenvío', async () => {
  const a = await iniciar('vendedor');
  const c = await padre(a);
  const t = operacion('tarea', 'crear', { cliente_id: c, titulo: 'Propia', prioridad: 'media' });
  const ac = operacion('actividad', 'crear', { cliente_id: c, tipo: 'llamada', resumen: 'Propia' });
  await push(a.token, [t, ac]);
  const b = await iniciar();
  rechazo(
    await unico(
      b.token,
      operacion('actividad', 'crear', { cliente_id: c, tipo: 'visita', resumen: 'No' }),
    ),
    'NO_ENCONTRADO',
  );
  await enEmpresa(a.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      a.cuenta.membresia_id,
    ]);
    await cliente.query('UPDATE tarea SET asignada_a=NULL WHERE id=$1', [t.entidad_id]);
  });
  await error(await pedir('POST', 'sync/push', a.token, { operaciones: [t] }), 403, 'SIN_PERMISO');
  await enEmpresa(a.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  await error(await pedir('POST', 'sync/push', a.token, { operaciones: [ac] }), 403, 'SIN_PERMISO');
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`sync agregados: ${rol} no crea tareas ni actividades`, async () => {
    const p = await iniciar(rol, 'negocio');
    const c = await padre(p);
    rechazo(
      await unico(p.token, operacion('tarea', 'crear', { titulo: 'No', prioridad: 'media' })),
      'SIN_PERMISO',
    );
    rechazo(
      await unico(
        p.token,
        operacion('actividad', 'crear', { cliente_id: c, tipo: 'visita', resumen: 'No' }),
      ),
      'SIN_PERMISO',
    );
  });
test('sync agregados: Gratis conserva actividad manual y rechaza tareas avanzadas', async () => {
  const p = await iniciar('dueno', 'gratis');
  const c = await padre(p);
  rechazo(
    await unico(p.token, operacion('tarea', 'crear', { titulo: 'No', prioridad: 'media' })),
    'CAPACIDAD_NO_DISPONIBLE',
  );
  assert.equal(
    (
      await unico(
        p.token,
        operacion('actividad', 'crear', { cliente_id: c, tipo: 'visita', resumen: 'Contacto' }),
      )
    ).estado,
    'ok',
  );
});
