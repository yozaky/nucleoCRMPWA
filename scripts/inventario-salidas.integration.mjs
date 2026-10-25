import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  movimientoRespuestaSchema,
  existenciasListaSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
test('salida conserva milésimas, no registra ventas y repite sin descontar dos veces', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    s = await productosStock(p, 1, '1.000', '1.001'),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Salida de muestra sintética',
    };
  const r = await moverStock(p, 'salidas', e, clave);
  assert.equal(r.status, 201, await r.clone().text());
  const a = movimientoRespuestaSchema.parse(await r.json());
  assert.equal(a.tipo, 'salida');
  assert.equal(a.cantidad, '-0.001');
  assert.equal(a.ref_tipo, null);
  assert.equal('costo_unitario' in a, false);
  const b = await moverStock(p, 'salidas', e, clave);
  assert.equal(b.status, 201);
  assert.deepEqual(await b.json(), a);
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT cantidad::text,(SELECT count(*)::int FROM nota_venta WHERE empresa_id=$1) notas FROM existencia WHERE empresa_id=$1 AND producto_id=$2',
      [p.cuenta.id, s.ids[0]],
    ),
  );
  assert.equal(d.rows[0].cantidad, '1.000');
  assert.equal(d.rows[0].notas, 0);
});
test('stock negativo bloqueado revierte todo y permite volver a intentar después de una entrada', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '1',
      motivo: 'Salida sin existencia',
    };
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
  );
  await error(await moverStock(p, 'salidas', e, clave), 409, 'ESTADO_INVALIDO');
  const vacio = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int n FROM movimiento_inventario WHERE empresa_id=$1', [
      p.cuenta.id,
    ]),
  );
  assert.equal(vacio.rows[0].n, 0);
  assert.equal(
    (await moverStock(p, 'entradas', { ...e, motivo: 'Entrada para surtir' })).status,
    201,
  );
  assert.equal((await moverStock(p, 'salidas', e, clave)).status, 201);
});
test('stock negativo permitido genera alerta y la clave no se comparte entre entrada y salida', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, null),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Salida autorizada',
    };
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=true WHERE id=$1', [p.cuenta.id]),
  );
  assert.equal((await moverStock(p, 'salidas', e, clave)).status, 201);
  const alerta = existenciasListaSchema.parse(
    await (await pedir('GET', 'inventario/alertas?almacen_id=' + s.almacen_id, p.token)).json(),
  );
  assert.equal(alerta.datos[0]?.cantidad, '-0.001');
  assert.equal(alerta.datos[0]?.negativa, true);
  await error(await moverStock(p, 'entradas', e, clave), 409, 'ESTADO_INVALIDO');
  await error(await moverStock(p, 'salidas', { ...e, cantidad: '-1' }), 400, 'VALIDACION');
  await error(await moverStock(p, 'salidas', { ...e, ref_tipo: 'nota_venta' }), 400, 'VALIDACION');
});
