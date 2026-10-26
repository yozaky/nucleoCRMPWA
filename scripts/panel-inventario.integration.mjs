import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { crearId } from '../packages/shared/dist/index.js';
import { conPanel, inventarioPanel } from './panel-fixture.mjs';
test('mínimos cuentan productos distintos, ceros ausentes, igualdad y almacenes activos', async () => {
  const p = await iniciar('dueno', 'negocio'),
    { ids, almacen_id } = await productosStock(p, 8);
  await enEmpresa(p.cuenta.id, async () => {
    const segundo = await cliente.query(
      "INSERT INTO almacen(empresa_id,nombre) VALUES($1,'Almacén sintético secundario') RETURNING id",
      [p.cuenta.id],
    );
    await cliente.query('UPDATE producto SET stock_minimo=NULL WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      ids[3],
    ]);
    await cliente.query('UPDATE producto SET activo=false WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      ids[4],
    ]);
    await cliente.query('UPDATE producto SET eliminado_en=now() WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      ids[5],
    ]);
    await cliente.query(
      'UPDATE producto SET controla_inventario=false WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, ids[6]],
    );
    for (const almacen of [almacen_id, segundo.rows[0].id])
      for (const [indice, cantidad] of /** @type {const} */ ([
        [1, '1.000'],
        [2, '-1.000'],
        [3, '-1.000'],
        [7, '2.000'],
      ])) {
        await cliente.query(
          "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,motivo,clave_idempotencia,creado_por,ocurrio_en) VALUES($1,$2,$3,'ajuste',$4,'Conteo sintético',$5,$6,now())",
          [p.cuenta.id, almacen, ids[indice], cantidad, crearId(), p.cuenta.membresia_id],
        );
        await cliente.query(
          'INSERT INTO existencia(empresa_id,almacen_id,producto_id,cantidad) VALUES($1,$2,$3,$4)',
          [p.cuenta.id, almacen, ids[indice], cantidad],
        );
      }
    await cliente.query(
      "INSERT INTO almacen(empresa_id,nombre,activo) VALUES($1,'Almacén sintético inactivo',false)",
      [p.cuenta.id],
    );
  });
  assert.deepEqual(await conPanel(p, inventarioPanel), { bajo_minimo: 2, alcance: 'todos' });
});
test('inventario no cruza empresa y devuelve null si el módulo se retira del plan', async () => {
  const a = await iniciar('dueno', 'negocio');
  await productosStock(a, 3);
  const p = await iniciar('vendedor', 'negocio');
  assert.deepEqual(await conPanel(p, inventarioPanel), { bajo_minimo: 0, alcance: 'todos' });
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','inventario',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  assert.equal(await conPanel(p, inventarioPanel), null);
});
