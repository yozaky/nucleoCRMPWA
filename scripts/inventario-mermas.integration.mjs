import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, movimientoRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
test('merma con motivo tiene tipo propio, cantidad contraria y no se repite', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    s = await productosStock(p, 1, '1.000', '1.001'),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Deterioro sintético documentado',
    };
  const r = await moverStock(p, 'mermas', e, clave);
  assert.equal(r.status, 201, await r.clone().text());
  const a = movimientoRespuestaSchema.parse(await r.json());
  assert.equal(a.tipo, 'merma');
  assert.equal(a.cantidad, '-0.001');
  assert.equal(a.motivo, e.motivo);
  assert.equal('costo_unitario' in a, false);
  const repetida = await moverStock(p, 'mermas', e, clave);
  assert.equal(repetida.status, 201);
  assert.deepEqual(await repetida.json(), a);
  await error(await moverStock(p, 'salidas', e, clave), 409, 'ESTADO_INVALIDO');
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(d.rows[0].cantidad, '1.000');
});
test('motivo y cantidad se validan; una merma no evita el bloqueo de stock negativo', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '1',
      motivo: 'Producto deteriorado sintético',
    };
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
  );
  await error(await moverStock(p, 'mermas', { ...e, motivo: '  ' }), 400, 'VALIDACION');
  await error(await moverStock(p, 'mermas', { ...e, cantidad: '0' }), 400, 'VALIDACION');
  await error(await moverStock(p, 'mermas', { ...e, costo_unitario: '1.00' }), 400, 'VALIDACION');
  await error(await moverStock(p, 'mermas', e), 409, 'ESTADO_INVALIDO');
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int n FROM movimiento_inventario WHERE empresa_id=$1', [
      p.cuenta.id,
    ]),
  );
  assert.equal(d.rows[0].n, 0);
});
