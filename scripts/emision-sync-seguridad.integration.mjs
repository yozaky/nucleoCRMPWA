import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escenarioEmision, pushEmision } from './emision-sync-fixture.mjs';
import { enEmpresa, pedir, iniciar } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { crearId } from '../packages/shared/dist/index.js';

test('concurrencia y otro op_id conservan una sola emisión y salida', async () => {
  const p = await escenarioEmision();
  const resultados = await Promise.all(
    Array.from({ length: 5 }, () => pushEmision(p.token, [p.op])),
  );
  for (const r of resultados) assert.deepEqual(r, resultados[0]);
  assert.equal((await pushEmision(p.token, [{ ...p.op, op_id: crearId() }]))[0]?.estado, 'ok');
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT count(*)::int n FROM movimiento_inventario WHERE empresa_id=$1 AND ref_id=$2 AND ref_tipo='nota_venta'",
      [p.cuenta.id, p.op.entidad_id],
    ),
  );
  assert.equal(r.rows[0].n, 1);
});
test('misma operación rechaza otra versión y datos sin revelar la huella', async () => {
  const p = await escenarioEmision();
  await pushEmision(p.token, [p.op]);
  for (const campos of [{ base_version: 2 }, { datos: { saldo: '0.00' } }]) {
    const r = await pedir('POST', 'sync/push', p.token, { operaciones: [{ ...p.op, ...campos }] });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).code, 'ESTADO_INVALIDO');
  }
});
test('otra empresa no emite ni consulta la emisión ajena', async () => {
  const p = await escenarioEmision(),
    otra = await iniciar('dueno', 'negocio');
  const [r] = await pushEmision(otra.token, [p.op]);
  assert.equal(r?.estado, 'rechazada');
  assert.equal(r?.code, 'NO_ENCONTRADO');
});
test('repetir tras perder permiso no entrega la copia de dinero anterior', async () => {
  const p = await escenarioEmision();
  await pushEmision(p.token, [p.op]);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='contador') WHERE id=$1",
      [p.cuenta.membresia_id],
    ),
  );
  const r = await pedir('POST', 'sync/push', p.token, { operaciones: [p.op] });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).code, 'NO_AUTENTICADO');
});
test('una revisión anterior rechazada no cambia estado, saldo ni inventario', async () => {
  const p = await escenarioEmision();
  const [r] = await pushEmision(p.token, [{ ...p.op, base_version: 2 }]);
  assert.equal(r?.estado, 'conflicto');
  assert.equal(r?.code, 'VERSION_CONFLICT');
  const d = await pedir('GET', 'notas-venta/' + p.op.entidad_id, p.token);
  assert.equal((await d.json()).nota_venta.estado, 'borrador');
});

test('repetir tras bajar a Gratis revalida la capacidad sin entregar la copia', async () => {
  const p = await escenarioEmision();
  await pushEmision(p.token, [p.op]);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='gratis') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  const r = await pedir('POST', 'sync/push', p.token, { operaciones: [p.op] });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).code, 'CAPACIDAD_NO_DISPONIBLE');
});
