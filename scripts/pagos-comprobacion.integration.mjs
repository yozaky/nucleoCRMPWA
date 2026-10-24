import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, pagoDetalleSchema } from '../packages/shared/dist/index.js';
import { origen, cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { pagar, entrada } from './pagos-fixture.mjs';
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} clave */
function comprobar(p, clave) {
  return fetch(origen.replace(/\/auth$/, '') + '/pagos/comprobar', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + p.token, 'Idempotency-Key': clave },
  });
}
test('comprobar recupera el recibo sin registrar dinero y conserva aislamiento y cabeceras privadas', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    ca = await padre(a),
    cb = await padre(b),
    clave = crearId();
  const r = await pagar(a, entrada(ca), clave);
  assert.equal(r.status, 201);
  const d = pagoDetalleSchema.parse(await r.json());
  assert.equal((await comprobar(b, clave)).status, 404);
  const q = await comprobar(a, clave);
  assert.equal(q.status, 200, await q.clone().text());
  assert.equal(q.headers.get('cache-control'), 'private, no-store');
  assert.equal(pagoDetalleSchema.parse(await q.json()).pago.id, d.pago.id);
  const rb = await pagar(b, entrada(cb, { monto: '20.02' }), clave);
  assert.equal(rb.status, 201);
  assert.equal(
    pagoDetalleSchema.parse(await (await comprobar(b, clave)).json()).pago.monto,
    '20.02',
  );
  assert.equal((await pagar(a, entrada(ca, { monto: '30.03' }), clave)).status, 409);
  assert.equal(
    pagoDetalleSchema.parse(await (await comprobar(a, clave)).json()).pago.monto,
    '40.01',
  );
  await enEmpresa(a.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE empresa_id=$1 AND id=$2', [
      a.cuenta.id,
      ca,
    ]),
  );
  assert.equal((await comprobar(a, clave)).status, 404);
});
test('comprobación requiere clave válida y plan, y funciona en suscripción de lectura', async () => {
  const p = await iniciar(),
    c = await padre(p),
    clave = crearId();
  await pagar(p, entrada(c), clave);
  assert.equal((await comprobar(p, '')).status, 400);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await comprobar(p, clave)).status, 200);
  const gratis = await iniciar('dueno', 'gratis');
  assert.equal((await comprobar(gratis, clave)).status, 403);
});
