import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existenciasListaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
test('existencias por almacén incluyen ceros, cursor, búsqueda literal y milésimas', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 52);
  const ruta = 'inventario/existencias?almacen_id=' + s.almacen_id;
  const r = await pedir('GET', ruta, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const a = existenciasListaSchema.parse(await r.json());
  assert.ok(a.datos[0]);
  assert.equal(a.datos.length, 50);
  assert.ok(a.siguiente_cursor);
  assert.equal(a.datos[0].cantidad, '0.000');
  const b = existenciasListaSchema.parse(
    await (await pedir('GET', ruta + '&cursor=' + a.siguiente_cursor, p.token)).json(),
  );
  assert.equal(b.datos.length, 2);
  assert.equal(b.siguiente_cursor, null);
  assert.equal(new Set([...a.datos, ...b.datos].map((x) => x.producto_id)).size, 52);
  const q = existenciasListaSchema.parse(
    await (await pedir('GET', ruta + '&q=Articulo%20sintetico%20051', p.token)).json(),
  );
  assert.equal(q.datos.length, 1);
  const vacio = existenciasListaSchema.parse(
    await (await pedir('GET', ruta + '&q=%25', p.token)).json(),
  );
  assert.equal(vacio.datos.length, 0);
  const milesima = await productosStock(p, 1, '1.000', '0.001');
  const exacta = existenciasListaSchema.parse(
    await (await pedir('GET', ruta + '&producto_id=' + milesima.ids[0], p.token)).json(),
  );
  assert.ok(exacta.datos[0]);
  assert.equal(exacta.datos[0].cantidad, '0.001');
  assert.equal('costo' in exacta.datos[0], false);
});
for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test('existencias se pueden consultar como ' + rol, async () => {
    const p = await iniciar(rol, 'negocio'),
      s = await productosStock(p);
    assert.equal(
      (await pedir('GET', 'inventario/existencias?almacen_id=' + s.almacen_id, p.token)).status,
      200,
    );
  });
test('otra empresa, almacén inactivo y planes se rechazan', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    b = await iniciar('dueno', 'negocio');
  await error(
    await pedir('GET', 'inventario/existencias?almacen_id=' + s.almacen_id, b.token),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal(
    (await pedir('GET', 'inventario/existencias?almacen_id=' + s.almacen_id, p.token)).status,
    200,
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE almacen SET activo=false WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      s.almacen_id,
    ]),
  );
  await error(
    await pedir('GET', 'inventario/existencias?almacen_id=' + s.almacen_id, p.token),
    404,
    'NO_ENCONTRADO',
  );
  const gratis = await iniciar('dueno', 'gratis');
  await error(
    await pedir('GET', 'inventario/existencias?almacen_id=' + s.almacen_id, gratis.token),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
  await error(await pedir('GET', 'inventario/existencias', b.token), 400, 'VALIDACION');
});
