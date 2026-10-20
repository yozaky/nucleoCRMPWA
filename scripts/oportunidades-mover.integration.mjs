import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error, oportunidad } from './crm-fixture.mjs';
import { oportunidadSchema } from '../packages/shared/dist/index.js';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/crm/actividades.service.js')} */
const { ActividadesService } = requireApi('./dist/crm/actividades.service.js');
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} id @param {number} version @param {string} etapa_id @param {string|null} motivo_perdida */
function mover(p, id, version, etapa_id, motivo_perdida = null) {
  return pedir('POST', `oportunidades/${id}/mover`, p.token, { version, etapa_id, motivo_perdida });
}
test('mover: ganada, reapertura y perdida conservan estado, motivo y eventos', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const { fila, etapas } = await oportunidad(p, c);
  const ganada = etapas.find((e) => e.tipo === 'ganada');
  const perdida = etapas.find((e) => e.tipo === 'perdida');
  assert.ok(ganada && perdida);
  let r = await mover(p, fila.id, 1, ganada.id);
  assert.equal(r.status, 200);
  let f = oportunidadSchema.parse(await r.json());
  assert.ok(f.cerrada_en);
  assert.equal(f.motivo_perdida, null);
  r = await mover(p, fila.id, 2, fila.etapa_id);
  assert.equal(r.status, 200);
  f = oportunidadSchema.parse(await r.json());
  assert.equal(f.cerrada_en, null);
  await error(await mover(p, fila.id, 3, perdida.id), 400, 'VALIDACION');
  r = await mover(p, fila.id, 3, perdida.id, 'Eligió otra propuesta');
  assert.equal(r.status, 200);
  f = oportunidadSchema.parse(await r.json());
  assert.equal(f.version, 4);
  assert.ok(f.cerrada_en);
  assert.equal(f.motivo_perdida, 'Eligió otra propuesta');
  await enEmpresa(p.cuenta.id, async () => {
    const e = await cliente.query('SELECT * FROM actividad WHERE ref_id=$1 ORDER BY id', [fila.id]);
    assert.equal(e.rowCount, 3);
    for (const a of e.rows) {
      assert.equal(a.tipo, 'cambio_etapa');
      assert.equal(a.autor_id, p.cuenta.membresia_id);
      assert.equal(a.cliente_id, c);
      assert.equal(a.ref_tipo, 'oportunidad');
    }
    assert.match(e.rows[0].resumen, /Cambió de/);
  });
});
test('mover: no duplica eventos con versión repetida, misma etapa o concurrencia', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const { fila, etapas } = await oportunidad(p, c);
  const otra = etapas.find((e) => e.tipo === 'abierta' && e.id !== fila.etapa_id);
  assert.ok(otra);
  assert.equal((await mover(p, fila.id, 1, fila.etapa_id)).status, 200);
  const resultados = await Promise.all([
    mover(p, fila.id, 1, otra.id),
    mover(p, fila.id, 1, otra.id),
  ]);
  assert.deepEqual(resultados.map((r) => r.status).sort(), [200, 409]);
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (await cliente.query('SELECT id FROM actividad WHERE ref_id=$1', [fila.id])).rowCount,
      1,
    ),
  );
});
test('mover: las etapas de otra empresa y los campos internos no se aceptan', async () => {
  const a = await iniciar();
  const c = await padre(a);
  const { fila } = await oportunidad(a, c);
  const b = await iniciar();
  const { etapas } = await oportunidad(b, await padre(b));
  assert.ok(etapas[0]);
  await error(await mover(a, fila.id, 1, etapas[0].id), 404, 'NO_ENCONTRADO');
  await error(await mover(b, fila.id, 1, etapas[0].id), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', `oportunidades/${fila.id}/mover`, a.token, {
      version: 1,
      etapa_id: fila.etapa_id,
      cerrada_en: new Date().toISOString(),
    }),
    400,
    'VALIDACION',
  );
  await error(await mover(a, fila.id, 1, fila.etapa_id, 'No corresponde'), 400, 'VALIDACION');
});
test('mover: una falla al registrar el evento revierte la oportunidad', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const { fila, etapas } = await oportunidad(p, c);
  const otra = etapas.find((e) => e.tipo === 'abierta' && e.id !== fila.etapa_id);
  assert.ok(otra);
  const servicio = app.get(ActividadesService);
  const original = servicio.cambioEtapa;
  servicio.cambioEtapa = () => {
    throw new Error('Falla sintética de evento.');
  };
  try {
    assert.equal((await mover(p, fila.id, 1, otra.id)).status, 500);
  } finally {
    servicio.cambioEtapa = original;
  }
  const actual = oportunidadSchema.parse(
    await (await pedir('GET', `oportunidades/${fila.id}`, p.token)).json(),
  );
  assert.equal(actual.version, 1);
  assert.equal(actual.etapa_id, fila.etapa_id);
});
