import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error } from './crm-fixture.mjs';
import { operacion, unico, rechazo } from './crm-sync-fixture.mjs';
import { oportunidadSchema, crearId } from '../packages/shared/dist/index.js';
/** @param {import('../packages/shared/dist/index.js').ResultadoSync} r */
function datos(r) {
  assert.ok('datos' in r);
  return oportunidadSchema.parse(r.datos);
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function alta(p) {
  const c = await padre(p);
  const etapas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT id,tipo FROM pipeline_etapa ORDER BY orden'),
  );
  const op = operacion('oportunidad', 'crear', {
    cliente_id: c,
    etapa_id: etapas.rows[0].id,
    titulo: 'Original',
  });
  const r = await unico(p.token, op);
  assert.equal(r.estado, 'ok');
  return { c, etapas: /** @type {{id:string,tipo:string}[]} */ (etapas.rows), op, fila: datos(r) };
}
test('sync oportunidades: alta conserva identidad, se repite y audita una vez', async () => {
  const p = await iniciar();
  const { op, fila } = await alta(p);
  assert.equal(fila.id, op.entidad_id);
  assert.equal(fila.creado_por, p.cuenta.membresia_id);
  const a = await unico(p.token, op);
  const b = await unico(p.token, { ...op, datos: { ...op.datos, titulo: 'No cambia' } });
  assert.deepEqual(a, b);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT id FROM oportunidad WHERE id=$1', [fila.id])).rowCount,
      1,
    );
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='oportunidad' AND entidad_id=$1",
          [fila.id],
        )
      ).rowCount,
      1,
    );
  });
});
test('sync oportunidades: mezcla por campo conserva servidor y aplica campo independiente', async () => {
  const p = await iniciar();
  const { fila } = await alta(p);
  assert.equal(
    (await pedir('PATCH', `oportunidades/${fila.id}`, p.token, { version: 1, titulo: 'Servidor' }))
      .status,
    200,
  );
  const r = await unico(
    p.token,
    operacion('oportunidad', 'actualizar', { titulo: 'Local', monto_estimado: '0.01' }, fila.id, 1),
  );
  assert.equal(r.estado, 'conflicto');
  const f = datos(r);
  assert.equal(f.titulo, 'Servidor');
  assert.equal(f.monto_estimado, '0.01');
  assert.equal(f.version, 3);
  const siguiente = await unico(
    p.token,
    operacion('oportunidad', 'actualizar', { cierre_estimado: '2026-12-01' }, fila.id, 1),
  );
  assert.equal(siguiente.estado, 'ok');
  assert.equal(datos(siguiente).version, 4);
  const equivalente = await unico(
    p.token,
    operacion('oportunidad', 'actualizar', { monto_estimado: '0.010' }, fila.id, 4),
  );
  rechazo(equivalente, 'VALIDACION');
  assert.equal(
    (
      await unico(
        p.token,
        operacion('oportunidad', 'actualizar', { titulo: 'Futura' }, fila.id, 99),
      )
    ).estado,
    'conflicto',
  );
});
test('sync oportunidades: mover usa su grupo de campos y no duplica actividad', async () => {
  const p = await iniciar();
  const { fila, etapas } = await alta(p);
  const etapa = etapas.find((e) => e.tipo === 'abierta' && e.id !== fila.etapa_id);
  const ganada = etapas.find((e) => e.tipo === 'ganada');
  const perdida = etapas.find((e) => e.tipo === 'perdida');
  assert.ok(etapa && ganada && perdida);
  await pedir('PATCH', `oportunidades/${fila.id}`, p.token, { version: 1, titulo: 'Otro texto' });
  const op = operacion('oportunidad', 'mover', { etapa_id: etapa.id }, fila.id, 1);
  const r = await unico(p.token, op);
  assert.equal(r.estado, 'ok');
  assert.deepEqual(await unico(p.token, op), r);
  assert.equal(
    (await unico(p.token, operacion('oportunidad', 'mover', { etapa_id: ganada.id }, fila.id, 1)))
      .estado,
    'conflicto',
  );
  rechazo(
    await unico(p.token, operacion('oportunidad', 'mover', { etapa_id: perdida.id }, fila.id, 3)),
    'VALIDACION',
  );
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT id FROM actividad WHERE ref_id=$1', [fila.id])).rowCount,
      1,
    );
    assert.equal(
      (await cliente.query('SELECT version FROM oportunidad WHERE id=$1', [fila.id])).rows[0]
        .version,
      3,
    );
  });
});
test('sync oportunidades: la baja prevalece, se repite y una edición no resucita', async () => {
  const p = await iniciar();
  const { fila } = await alta(p);
  await pedir('PATCH', `oportunidades/${fila.id}`, p.token, {
    version: 1,
    titulo: 'Nueva versión',
  });
  const op = operacion('oportunidad', 'eliminar', {}, fila.id, 1);
  const r = await unico(p.token, op);
  assert.equal(r.estado, 'ok');
  assert.ok(datos(r).eliminado_en);
  assert.deepEqual(await unico(p.token, op), r);
  const ed = await unico(
    p.token,
    operacion('oportunidad', 'actualizar', { titulo: 'No resucitar' }, fila.id, 1),
  );
  assert.equal(ed.estado, 'conflicto');
  assert.ok(datos(ed).eliminado_en);
});
test('sync oportunidades: campos de servidor, etapa por PATCH y padres cruzados se rechazan', async () => {
  const a = await iniciar();
  const { fila, c } = await alta(a);
  const b = await iniciar();
  rechazo(
    await unico(b.token, operacion('oportunidad', 'actualizar', { titulo: 'Ajena' }, fila.id, 1)),
    'NO_ENCONTRADO',
  );
  for (const entrada of [
    { cliente_id: crearId() },
    { etapa_id: fila.etapa_id },
    { version: 1, titulo: 'No' },
    { cerrada_en: null },
  ])
    rechazo(
      await unico(a.token, operacion('oportunidad', 'actualizar', entrada, fila.id, 1)),
      'VALIDACION',
    );
  const otra = operacion('oportunidad', 'crear', {
    cliente_id: c,
    etapa_id: fila.etapa_id,
    titulo: 'No',
  });
  rechazo(await unico(b.token, otra), 'NO_ENCONTRADO');
});
test('sync oportunidades: reasignar retira también las respuestas guardadas y Gratis deniega', async () => {
  const p = await iniciar('vendedor');
  const { op, fila } = await alta(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]);
    await cliente.query('UPDATE oportunidad SET responsable_id=NULL WHERE id=$1', [fila.id]);
  });
  await error(await pedir('POST', 'sync/push', p.token, { operaciones: [op] }), 403, 'SIN_PERMISO');
  const g = await iniciar('dueno', 'gratis');
  const c = await padre(g);
  rechazo(
    await unico(
      g.token,
      operacion('oportunidad', 'crear', { cliente_id: c, etapa_id: crearId(), titulo: 'No' }),
    ),
    'CAPACIDAD_NO_DISPONIBLE',
  );
});
