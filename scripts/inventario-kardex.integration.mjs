import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movimientosListaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test('kardex proyecta costos para ' + rol, async () => {
    const p = await iniciar(rol, 'negocio'),
      s = await productosStock(p, 1, '1.000', '1.001');
    const r = await pedir(
      'GET',
      `inventario/movimientos?almacen_id=${s.almacen_id}&producto_id=${s.ids[0]}`,
      p.token,
    );
    assert.equal(r.status, 200, await r.clone().text());
    const d = movimientosListaSchema.parse(await r.json()),
      m = d.datos[0];
    assert.ok(m);
    assert.equal(m.existencia_resultante, '1.001');
    assert.equal('clave_idempotencia' in m, false);
    assert.equal('solicitud_hash' in m, false);
    assert.equal('costo_unitario' in m, rol === 'dueno' || rol === 'contador');
    if ('costo_unitario' in m) assert.equal(m.costo_unitario, '2.01');
  });
test('el acumulado incluye movimientos anteriores al filtro y al cursor', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '0.000', '2.000');
  await enEmpresa(p.cuenta.id, async () => {
    for (let n = 0; n < 52; n++)
      await cliente.query(
        "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,motivo,clave_idempotencia,ocurrio_en) VALUES($1,$2,$3,'salida',-0.001,'Salida sintética',$4,'2026-10-26T18:00:00Z')",
        [p.cuenta.id, s.almacen_id, s.ids[0], 'salida-' + n],
      );
  });
  const ruta = `inventario/movimientos?almacen_id=${s.almacen_id}&producto_id=${s.ids[0]}&desde=2026-10-26T00:00:00Z`;
  const a = movimientosListaSchema.parse(await (await pedir('GET', ruta, p.token)).json());
  assert.equal(a.datos.length, 50);
  assert.ok(a.datos[0]);
  assert.equal(a.datos[0].existencia_resultante, '1.999');
  assert.ok(a.siguiente_cursor);
  const b = movimientosListaSchema.parse(
    await (await pedir('GET', ruta + '&cursor=' + a.siguiente_cursor, p.token)).json(),
  );
  assert.equal(b.datos.length, 2);
  assert.equal(b.datos.at(-1)?.existencia_resultante, '1.948');
  assert.equal(b.siguiente_cursor, null);
  const ajena = await iniciar('dueno', 'negocio');
  await error(await pedir('GET', ruta, ajena.token), 404, 'NO_ENCONTRADO');
  await error(await pedir('GET', ruta + '&hasta=2026-10-25T00:00:00Z', p.token), 400, 'VALIDACION');
});
