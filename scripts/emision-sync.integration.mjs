import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escenarioEmision, pushEmision } from './emision-sync-fixture.mjs';
import { enEmpresa, pedir } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { notaVentaCopiaSyncSchema } from '../packages/shared/dist/index.js';

test('push emite con stock y saldo exactos y repite la misma respuesta sin costos', async () => {
  const p = await escenarioEmision();
  const r = await pushEmision(p.token, [p.op]);
  assert.equal(r[0]?.estado, 'ok');
  const d = notaVentaCopiaSyncSchema.parse(r[0]?.datos);
  assert.equal(d.estado, 'emitida');
  assert.equal(d.saldo, '11.62');
  assert.ok(!JSON.stringify(d).includes('costo_unitario'));
  assert.deepEqual(await pushEmision(p.token, [p.op]), r);
  const stock = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      p.s.ids[0],
    ]),
  );
  assert.equal(stock.rows[0].cantidad, '4.000');
});
test('rechazar una partida posterior revierte todas las salidas y conserva el borrador', async () => {
  const p = await escenarioEmision('dueno', 2);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [
      p.cuenta.id,
    ]);
    await cliente.query('UPDATE existencia SET cantidad=0 WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      p.s.ids[1],
    ]);
  });
  const [r] = await pushEmision(p.token, [p.op]);
  assert.equal(r?.estado, 'rechazada');
  assert.equal(r?.code, 'ESTADO_INVALIDO');
  const rows = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      p.s.ids[0],
    ]),
  );
  assert.equal(rows.rows[0].cantidad, '5.001');
  const nota = await pedir('GET', 'notas-venta/' + p.op.entidad_id, p.token);
  assert.equal((await nota.json()).nota_venta.estado, 'borrador');
});
