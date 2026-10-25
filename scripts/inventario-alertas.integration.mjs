import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existenciasListaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
test('alerta incluye cero sin fila y negativo sin mínimo; igualdad no genera alerta', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cero = await productosStock(p),
    igual = await productosStock(p, 1, '1.000', '1.000'),
    negativo = await productosStock(p, 1, null, '-0.001');
  await productosStock(p, 1, null);
  await productosStock(p, 1, '0.000');
  const ruta = 'inventario/alertas?almacen_id=' + cero.almacen_id,
    r = await pedir('GET', ruta, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  const d = existenciasListaSchema.parse(await r.json());
  assert.equal(d.datos.length, 2);
  const c = d.datos.find((x) => x.producto_id === cero.ids[0]),
    n = d.datos.find((x) => x.producto_id === negativo.ids[0]);
  assert.ok(c);
  assert.ok(n);
  assert.equal(c.bajo_minimo, true);
  assert.equal(c.cantidad, '0.000');
  assert.equal(n.negativa, true);
  assert.equal(n.bajo_minimo, false);
  assert.ok(!d.datos.some((x) => x.producto_id === igual.ids[0]));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE producto SET activo=false WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      cero.ids[0],
    ]),
  );
  const a = existenciasListaSchema.parse(await (await pedir('GET', ruta, p.token)).json());
  assert.equal(a.datos.length, 1);
});
test('alertas filtran antes de paginar y conservan aislamiento y capacidad', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 52);
  await productosStock(p, 2, '0.000');
  const ruta = 'inventario/alertas?almacen_id=' + s.almacen_id;
  const a = existenciasListaSchema.parse(await (await pedir('GET', ruta, p.token)).json());
  assert.equal(a.datos.length, 50);
  assert.ok(a.siguiente_cursor);
  const b = existenciasListaSchema.parse(
    await (await pedir('GET', ruta + '&cursor=' + a.siguiente_cursor, p.token)).json(),
  );
  assert.equal(b.datos.length, 2);
  assert.equal(b.siguiente_cursor, null);
  const otro = await iniciar('dueno', 'negocio');
  await error(await pedir('GET', ruta, otro.token), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  await error(await pedir('GET', ruta, p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
