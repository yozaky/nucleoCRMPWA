import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error, oportunidad } from './crm-fixture.mjs';
import { tareaSchema, tareasListaSchema, crearId } from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {Record<string,unknown>} datos */
async function crear(p, datos = {}) {
  const r = await pedir('POST', 'tareas', p.token, {
    titulo: 'Llamar al cliente',
    prioridad: 'media',
    ...datos,
  });
  assert.equal(r.status, 201);
  return tareaSchema.parse(await r.json());
}
test('tareas: alta, edición, completar y reapertura con fechas y origen del servidor', async () => {
  const p = await iniciar();
  const f = await crear(p, { recordar_en: '2026-12-01T10:00:00Z' });
  assert.equal(f.origen_tipo, 'manual');
  assert.equal(f.estado, 'pendiente');
  assert.equal(f.asignada_a, p.cuenta.membresia_id);
  assert.equal(f.completada_en, null);
  const editar = await pedir('PATCH', `tareas/${f.id}`, p.token, {
    version: 1,
    recordar_en: null,
    prioridad: 'alta',
  });
  assert.equal(editar.status, 200);
  assert.equal(tareaSchema.parse(await editar.json()).recordar_en, null);
  const r = await pedir('POST', `tareas/${f.id}/completar`, p.token, { version: 2 });
  assert.equal(r.status, 200);
  const hecha = tareaSchema.parse(await r.json());
  assert.equal(hecha.estado, 'hecha');
  assert.ok(hecha.completada_en);
  await error(
    await pedir('POST', `tareas/${f.id}/completar`, p.token, { version: 2 }),
    409,
    'VERSION_CONFLICT',
  );
  const abierta = await pedir('PATCH', `tareas/${f.id}`, p.token, {
    version: 3,
    estado: 'pendiente',
  });
  assert.equal(abierta.status, 200);
  assert.equal(tareaSchema.parse(await abierta.json()).completada_en, null);
});
test('tareas: hoy y vencidas respetan medianoche local, nulos y estado pendiente', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE empresa SET zona_horaria='Pacific/Kiritimati' WHERE id=$1", [
      p.cuenta.id,
    ]);
    await cliente.query(
      `INSERT INTO tarea(empresa_id,asignada_a,titulo,prioridad,vence_en)
   SELECT e.id,$2,nombre,'media',momento FROM empresa e CROSS JOIN LATERAL (
    SELECT (((now() AT TIME ZONE e.zona_horaria)::date)::timestamp AT TIME ZONE e.zona_horaria) d
   ) limites CROSS JOIN LATERAL (VALUES ('Antes',d-interval '1 millisecond'),('Inicio',d),('Final',d+interval '1 day'-interval '1 millisecond'),('Siguiente',d+interval '1 day')) AS tiempos(nombre,momento) WHERE e.id=$1`,
      [p.cuenta.id, p.cuenta.membresia_id],
    );
  });
  await crear(p);
  for (const [vence, titulos] of /** @type {[string,string[]][]} */ ([
    ['hoy', ['Inicio', 'Final']],
    ['vencidas', ['Antes']],
  ])) {
    const r = await pedir('GET', `tareas?mias=true&vence=${vence}`, p.token);
    assert.equal(r.status, 200);
    const l = tareasListaSchema.parse(await r.json());
    assert.deepEqual(l.datos.map((f) => f.titulo).sort(), titulos.sort());
  }
  const l = tareasListaSchema.parse(
    await (await pedir('GET', 'tareas?mias=false&limit=2', p.token)).json(),
  );
  assert.equal(l.datos.length, 2);
  assert.ok(l.siguiente_cursor);
});
test('tareas: relaciones vigentes, cliente derivado de oportunidad y referencias cruzadas', async () => {
  const a = await iniciar();
  const c = await padre(a);
  const { fila } = await oportunidad(a, c);
  const f = await crear(a, { oportunidad_id: fila.id });
  assert.equal(f.cliente_id, c);
  const otro = await padre(a);
  await error(
    await pedir('POST', 'tareas', a.token, {
      titulo: 'No',
      prioridad: 'media',
      cliente_id: otro,
      oportunidad_id: fila.id,
    }),
    400,
    'VALIDACION',
  );
  const b = await iniciar();
  await error(await pedir('GET', `tareas/${f.id}`, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', `tareas/${f.id}/completar`, b.token, { version: 1 }),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('POST', 'tareas', b.token, { titulo: 'No', prioridad: 'media', cliente_id: c }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(a.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  await error(await pedir('GET', `tareas/${f.id}`, a.token), 404, 'NO_ENCONTRADO');
});
test('tareas: propios no se amplía con clientes todos y asignar fuera de alcance se rechaza', async () => {
  const p = await iniciar('vendedor');
  const f = await crear(p);
  await error(
    await pedir('PATCH', `tareas/${f.id}`, p.token, { version: 1, asignada_a: null }),
    403,
    'SIN_PERMISO',
  );
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]);
    await cliente.query('UPDATE tarea SET asignada_a=NULL WHERE id=$1', [f.id]);
  });
  await error(await pedir('GET', `tareas/${f.id}`, p.token), 404, 'NO_ENCONTRADO');
  assert.equal(
    tareasListaSchema.parse(await (await pedir('GET', 'tareas?mias=false', p.token)).json()).datos
      .length,
    0,
  );
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`tareas: ${rol} no obtiene tareas por el plan`, async () => {
    const p = await iniciar(rol, 'negocio');
    await error(await pedir('GET', 'tareas', p.token), 403, 'SIN_PERMISO');
  });
test('tareas: plan, estados de suscripción y cuerpos estrictos', async () => {
  const p = await iniciar('dueno', 'gratis');
  await error(await pedir('GET', 'tareas', p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const f = await crear(p);
  for (const e of [
    { version: 1 },
    { version: 1, cliente_id: crearId() },
    { version: 1, completada_en: new Date().toISOString() },
    { version: 1, prioridad: 'urgente' },
  ])
    await error(await pedir('PATCH', `tareas/${f.id}`, p.token, e), 400, 'VALIDACION');
  for (const q of ['mias=1', 'vence=manana', 'limit=51'])
    await error(await pedir('GET', `tareas?${q}`, p.token), 400, 'VALIDACION');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', `tareas/${f.id}`, p.token)).status, 200);
  await error(
    await pedir('POST', `tareas/${f.id}/completar`, p.token, { version: 1 }),
    403,
    'SIN_PERMISO',
  );
});
