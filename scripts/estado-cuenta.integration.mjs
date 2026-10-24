import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estadoCuentaRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
test('cuenta paginada muestra saldo vigente aunque las filas se filtren por periodo', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '20.02');
  await nota(p, c, '10.01');
  await pagar(
    p,
    entrada(c, {
      monto: '40.04',
      aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '10.01' }],
    }),
  );
  const r = await pedir('GET', `clientes/${c}/estado-de-cuenta?limit=1`, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const d = estadoCuentaRespuestaSchema.parse(await r.json());
  assert.equal(d.saldo_notas, '20.02');
  assert.equal(d.saldo_a_favor, '30.03');
  assert.equal(d.saldo_actual, '-10.01');
  assert.ok(d.siguiente_notas);
  assert.equal(d.notas.length, 1);
  assert.equal(d.pagos.length, 1);
  assert.equal(d.alcance, 'todos');
  const s = await pedir(
    'GET',
    `clientes/${c}/estado-de-cuenta?limit=1&cursor_notas=${d.siguiente_notas}`,
    p.token,
  );
  assert.equal(estadoCuentaRespuestaSchema.parse(await s.json()).notas.length, 1);
  const filtro = estadoCuentaRespuestaSchema.parse(
    await (
      await pedir('GET', `clientes/${c}/estado-de-cuenta?fecha_desde=2026-10-25`, p.token)
    ).json(),
  );
  assert.equal(filtro.notas.length, 0);
  assert.equal(filtro.pagos.length, 0);
  assert.equal(filtro.saldo_actual, '-10.01');
  assert.ok(!JSON.stringify(d).includes('costo'));
  assert.equal(
    (await pedir('GET', `clientes/${c}/estado-de-cuenta?q=ignorado`, p.token)).status,
    400,
  );
  assert.equal(
    (await pedir('GET', `clientes/${c}/estado-de-cuenta?cursor=${c}`, p.token)).status,
    400,
  );
  const a = await iniciar();
  assert.equal((await pedir('GET', `clientes/${c}/estado-de-cuenta`, a.token)).status, 404);
});
test('Vendedor consulta únicamente notas y pagos propios, con alcance explícito', async () => {
  const p = await iniciar('vendedor'),
    c = await padre(p),
    n = await nota(p, c, '30.03');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE membresia SET puede_cobrar=true WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      p.cuenta.membresia_id,
    ]),
  );
  await pagar(
    p,
    entrada(c, {
      monto: '10.01',
      aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '10.01' }],
    }),
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en) VALUES($1,$2,'NV-000002','emitida','2026-10-24','2026-10-24',5,5,5,'ajena',1,now())",
      [p.cuenta.id, c],
    ),
  );
  const d = estadoCuentaRespuestaSchema.parse(
    await (await pedir('GET', `clientes/${c}/estado-de-cuenta`, p.token)).json(),
  );
  assert.equal(d.alcance, 'propios');
  assert.equal(d.notas.length, 1);
  assert.equal(d.notas[0]?.id, n.id);
  assert.equal(d.pagos.length, 1);
  assert.equal(d.saldo_actual, '20.02');
});
test('Caja y Contador consultan estado mínimo; plan gratis no habilita cobranza', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p);
    const r = await pedir('GET', `clientes/${c}/estado-de-cuenta`, p.token);
    assert.equal(r.status, 200, await r.clone().text());
    assert.deepEqual(
      Object.keys(estadoCuentaRespuestaSchema.parse(await r.json()).cliente).sort(),
      ['id', 'nombre', 'saldo', 'telefono'],
    );
  }
  const p = await iniciar('dueno', 'gratis'),
    c = await padre(p);
  assert.equal((await pedir('GET', `clientes/${c}/estado-de-cuenta`, p.token)).status, 403);
});
