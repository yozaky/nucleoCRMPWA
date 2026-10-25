import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, movimientoRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
test('conteo cero calcula el delta exacto y repetir no vuelve a fijar el conteo', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '1.000', '1.001'),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad_final: '0',
      motivo: 'Conteo físico sintético',
    };
  const r = await moverStock(p, 'ajustes', e, clave);
  assert.equal(r.status, 201, await r.clone().text());
  const a = movimientoRespuestaSchema.parse(await r.json());
  assert.equal(a.cantidad, '-1.001');
  assert.equal(a.tipo, 'ajuste');
  assert.equal(
    (
      await moverStock(p, 'entradas', {
        almacen_id: s.almacen_id,
        producto_id: s.ids[0],
        cantidad: '1',
        motivo: 'Entrada posterior',
      })
    ).status,
    201,
  );
  const b = await moverStock(p, 'ajustes', { ...e, cantidad_final: '0.000' }, clave);
  assert.equal(b.status, 201);
  assert.deepEqual(await b.json(), a);
  await error(
    await moverStock(p, 'ajustes', { ...e, cantidad_final: '2' }, clave),
    409,
    'ESTADO_INVALIDO',
  );
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(d.rows[0].cantidad, '1.000');
});
test('conteos concurrentes calculan el delta una vez bajo el bloqueo del libro', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    s = await productosStock(p),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad_final: '2.001',
      motivo: 'Conteo concurrente',
    };
  const respuestas = await Promise.all(
    Array.from({ length: 4 }, () => moverStock(p, 'ajustes', e, clave)),
  );
  const ids = [];
  for (const r of respuestas) {
    assert.equal(r.status, 201, await r.clone().text());
    ids.push(movimientoRespuestaSchema.parse(await r.json()).id);
  }
  assert.equal(new Set(ids).size, 1);
  await error(await moverStock(p, 'ajustes', e), 409, 'ESTADO_INVALIDO');
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(d.rows[0].cantidad, '2.001');
});
test('el ajuste valida producto y almacén y respeta la configuración de negativos', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    b = await iniciar('dueno', 'negocio'),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad_final: '-0.001',
      motivo: 'Conteo negativo sintético',
    };
  await error(await moverStock(b, 'ajustes', e), 404, 'NO_ENCONTRADO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
  );
  await error(await moverStock(p, 'ajustes', e), 409, 'ESTADO_INVALIDO');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=true WHERE id=$1', [p.cuenta.id]),
  );
  assert.equal((await moverStock(p, 'ajustes', e)).status, 201);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE producto SET activo=false WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  await error(await moverStock(p, 'ajustes', { ...e, cantidad_final: '0' }), 404, 'NO_ENCONTRADO');
});
