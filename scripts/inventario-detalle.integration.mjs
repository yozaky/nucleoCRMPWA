import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  movimientoKardexSchema,
  movimientosListaSchema,
  movimientoRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador']))
  test('detalle privado de movimiento para ' + rol, async () => {
    const p = await iniciar(rol, 'negocio'),
      s = await productosStock(p, 1, '0', '0.001');
    const lista = movimientosListaSchema.parse(
        await (
          await pedir('GET', `inventario/movimientos?almacen_id=${s.almacen_id}`, p.token)
        ).json(),
      ),
      m = lista.datos[0];
    assert.ok(m);
    const r = await pedir('GET', 'inventario/movimientos/' + m.id.toUpperCase(), p.token);
    assert.equal(r.status, 200, await r.clone().text());
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    const d = movimientoKardexSchema.parse(await r.json());
    assert.deepEqual(d, m);
    assert.equal('clave_idempotencia' in d, false);
    assert.equal('solicitud_hash' in d, false);
    assert.equal('costo_unitario' in d, rol === 'dueno' || rol === 'contador');
  });
test('detalle conserva acumulado histórico tras nuevas entradas y retiro del catálogo', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '0', '2.000');
  const e = {
    almacen_id: s.almacen_id,
    producto_id: s.ids[0],
    cantidad: '0.001',
    motivo: 'Entrada histórica',
  };
  const r = await moverStock(p, 'entradas', e);
  assert.equal(r.status, 201);
  const m = movimientoRespuestaSchema.parse(await r.json());
  assert.equal((await moverStock(p, 'entradas', { ...e, cantidad: '1.000' })).status, 201);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      'UPDATE producto SET activo=false,controla_inventario=false,eliminado_en=now() WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, s.ids[0]],
    );
    await cliente.query(
      'UPDATE almacen SET activo=false,eliminado_en=now() WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, s.almacen_id],
    );
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      p.cuenta.id,
    ]);
  });
  const antes = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text,version FROM existencia WHERE empresa_id=$1', [
      p.cuenta.id,
    ]),
  );
  for (let n = 0; n < 2; n++) {
    const d = await pedir('GET', 'inventario/movimientos/' + m.id, p.token);
    assert.equal(d.status, 200, await d.clone().text());
    assert.equal(movimientoKardexSchema.parse(await d.json()).existencia_resultante, '2.001');
  }
  const despues = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text,version FROM existencia WHERE empresa_id=$1', [
      p.cuenta.id,
    ]),
  );
  assert.deepEqual(antes.rows, despues.rows);
  assert.equal(despues.rows[0].cantidad, '3.001');
});
test('detalle rechaza empresa ajena, identificador inválido y capacidad retirada con token vigente', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '0', '1.000'),
    b = await iniciar('dueno', 'negocio');
  const lista = movimientosListaSchema.parse(
      await (
        await pedir('GET', `inventario/movimientos?almacen_id=${s.almacen_id}`, p.token)
      ).json(),
    ),
    m = lista.datos[0];
  assert.ok(m);
  await error(await pedir('GET', 'inventario/movimientos/' + m.id, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('GET', 'inventario/movimientos/' + crearId(), p.token),
    404,
    'NO_ENCONTRADO',
  );
  await error(await pedir('GET', 'inventario/movimientos/no-es-id', p.token), 400, 'VALIDACION');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='inicio') WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  await error(
    await pedir('GET', 'inventario/movimientos/' + m.id, p.token),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
});
