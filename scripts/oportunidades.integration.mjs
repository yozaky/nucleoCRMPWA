import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error } from './crm-fixture.mjs';
import {
  oportunidadSchema,
  oportunidadesListaSchema,
  crearId,
} from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c @param {Record<string,unknown>} cambios */
async function entrada(p, c, cambios = {}) {
  const e = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT id FROM pipeline_etapa WHERE empresa_id=$1 AND tipo='abierta' ORDER BY orden LIMIT 1",
      [p.cuenta.id],
    ),
  );
  return {
    cliente_id: c,
    etapa_id: e.rows[0].id,
    titulo: 'Venta sintética',
    monto_estimado: '0.01',
    ...cambios,
  };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c @param {Record<string,unknown>} cambios */
async function crear(p, c, cambios = {}) {
  const r = await pedir('POST', 'oportunidades', p.token, await entrada(p, c, cambios));
  assert.equal(r.status, 201);
  return oportunidadSchema.parse(await r.json());
}
test('oportunidades: crear, consultar, editar y conservar centavos e identidad', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const o = await crear(p, c);
  assert.equal(o.monto_estimado, '0.01');
  assert.equal(o.responsable_id, p.cuenta.membresia_id);
  const r = await pedir('PATCH', `oportunidades/${o.id}`, p.token, {
    version: 1,
    titulo: 'Propuesta final',
    monto_estimado: null,
    cierre_estimado: '2026-12-01',
  });
  assert.equal(r.status, 200);
  const f = oportunidadSchema.parse(await r.json());
  assert.equal(f.version, 2);
  assert.equal(f.cierre_estimado, '2026-12-01');
  assert.equal(f.monto_estimado, null);
  assert.equal(f.cliente_id, c);
  const detalle = await pedir('GET', `oportunidades/${o.id}`, p.token);
  assert.equal(detalle.status, 200);
  assert.equal(detalle.headers.get('cache-control'), 'no-store');
  assert.deepEqual(oportunidadSchema.parse(await detalle.json()), f);
  await error(
    await pedir('PATCH', `oportunidades/${o.id}`, p.token, { version: 1, titulo: 'Vieja' }),
    409,
    'VERSION_CONFLICT',
  );
});
test('oportunidades: paginación y filtros siempre intersectan el alcance', async () => {
  const p = await iniciar('vendedor');
  const c = await padre(p);
  const a = await crear(p, c);
  await crear(p, c, { titulo: 'Segunda' });
  const r = await pedir('GET', 'oportunidades?limit=1', p.token);
  const l = oportunidadesListaSchema.parse(await r.json());
  assert.equal(l.datos.length, 1);
  assert.ok(l.siguiente_cursor);
  const s = await pedir('GET', `oportunidades?limit=1&cursor=${l.siguiente_cursor}`, p.token);
  assert.equal(oportunidadesListaSchema.parse(await s.json()).siguiente_cursor, null);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]);
    await cliente.query('UPDATE oportunidad SET responsable_id=NULL WHERE id=$1', [a.id]);
  });
  await error(await pedir('GET', `oportunidades/${a.id}`, p.token), 404, 'NO_ENCONTRADO');
  const f = await pedir('GET', `oportunidades?cliente_id=${c}`, p.token);
  assert.equal(oportunidadesListaSchema.parse(await f.json()).datos.length, 1);
  await error(
    await pedir('PATCH', `oportunidades/${a.id}`, p.token, { version: 2, titulo: 'No guardar' }),
    404,
    'NO_ENCONTRADO',
  );
});
test('oportunidades: dos empresas y referencias cruzadas no revelan datos', async () => {
  const a = await iniciar();
  const ca = await padre(a);
  const o = await crear(a, ca);
  const b = await iniciar();
  const cb = await padre(b);
  await error(await pedir('GET', `oportunidades/${o.id}`, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('PATCH', `oportunidades/${o.id}`, b.token, { version: 1, titulo: 'No' }),
    404,
    'NO_ENCONTRADO',
  );
  for (const campos of [
    { cliente_id: ca },
    { etapa_id: o.etapa_id },
    { responsable_id: a.cuenta.membresia_id },
  ]) {
    const r = await pedir('POST', 'oportunidades', b.token, await entrada(b, cb, campos));
    assert.ok([400, 404].includes(r.status));
  }
});
test('oportunidades: validación de campos internos, padre inmutable, etapa separada y responsables vigentes', async () => {
  const p = await iniciar('vendedor');
  const c = await padre(p);
  const o = await crear(p, c);
  for (const datos of [
    { version: 1 },
    { version: 1, cliente_id: c },
    { version: 1, etapa_id: o.etapa_id },
    { version: 1, empresa_id: p.cuenta.id },
    { version: 1, monto_estimado: 0.01 },
  ])
    await error(await pedir('PATCH', `oportunidades/${o.id}`, p.token, datos), 400, 'VALIDACION');
  await error(
    await pedir('PATCH', `oportunidades/${o.id}`, p.token, { version: 1, responsable_id: null }),
    403,
    'SIN_PERMISO',
  );
  const cerrada = await enEmpresa(p.cuenta.id, () =>
    cliente.query("SELECT id FROM pipeline_etapa WHERE tipo='ganada'"),
  );
  await error(
    await pedir(
      'POST',
      'oportunidades',
      p.token,
      await entrada(p, c, { etapa_id: cerrada.rows[0].id }),
    ),
    409,
    'ESTADO_INVALIDO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  await error(await pedir('GET', `oportunidades/${o.id}`, p.token), 404, 'NO_ENCONTRADO');
  assert.equal(
    oportunidadesListaSchema.parse(await (await pedir('GET', 'oportunidades', p.token)).json())
      .datos.length,
    0,
  );
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`oportunidades: ${rol} no obtiene permiso por tener plan`, async () => {
    const p = await iniciar(rol, 'negocio');
    await error(await pedir('GET', 'oportunidades', p.token), 403, 'SIN_PERMISO');
    await error(
      await pedir('POST', 'oportunidades', p.token, {
        cliente_id: crearId(),
        etapa_id: crearId(),
        titulo: 'No',
      }),
      403,
      'SIN_PERMISO',
    );
  });
test('oportunidades: Gratis sin capacidad; vencida solo consulta', async () => {
  const p = await iniciar('dueno', 'gratis');
  await error(await pedir('GET', 'oportunidades', p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const c = await padre(p);
  const o = await crear(p, c);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', `oportunidades/${o.id}`, p.token)).status, 200);
  await error(
    await pedir('PATCH', `oportunidades/${o.id}`, p.token, { version: 1, titulo: 'No' }),
    403,
    'SIN_PERMISO',
  );
});
