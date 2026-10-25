import assert from 'node:assert/strict';
import { cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
import { origen } from './auth-fixture.mjs';
import { crearId } from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>} p @param {string} ruta @param {unknown} cuerpo @param {string|null} clave */
export function moverStock(p, ruta, cuerpo, clave = crearId()) {
  return fetch(origen.replace(/\/auth$/, '') + '/inventario/' + ruta, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + p.token,
      'Content-Type': 'application/json',
      ...(clave ? { 'Idempotency-Key': clave } : {}),
    },
    body: JSON.stringify(cuerpo),
  });
}
/** @param {Pick<Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>, 'cuenta'>} p @param {number} cantidad @param {string|null} minimo @param {string} saldo */
export async function productosStock(p, cantidad = 1, minimo = '1.000', saldo = '0.000') {
  return enEmpresa(p.cuenta.id, async () => {
    const almacenes = await cliente.query(
      'SELECT id FROM almacen WHERE empresa_id=$1 AND activo ORDER BY es_principal DESC,id LIMIT 1',
      [p.cuenta.id],
    );
    const almacen_id = String(almacenes.rows[0].id);
    /** @type {string[]} */ const ids = [];
    for (let n = 0; n < cantidad; n++) {
      const r = await cliente.query(
        "INSERT INTO producto(empresa_id,tipo,nombre,sku,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario,stock_minimo,costo) SELECT $1,'producto',$2,$3,(SELECT id FROM unidad_medida ORDER BY id LIMIT 1),(SELECT id FROM impuesto WHERE empresa_id IS NULL ORDER BY id LIMIT 1),10.01,false,true,$4,2.01 RETURNING id",
        [
          p.cuenta.id,
          'Artículo sintético ' + String(n).padStart(3, '0'),
          'SINT-' + String(n).padStart(3, '0'),
          minimo,
        ],
      );
      const producto_id = String(r.rows[0].id);
      ids.push(producto_id);
      if (saldo !== '0.000') {
        await cliente.query(
          "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,costo_unitario,motivo,clave_idempotencia,ocurrio_en,creado_por) VALUES($1,$2,$3::uuid,'ajuste',$4,2.01,'Existencia sintética',$3::text,'2026-10-25T18:00:00Z',$5)",
          [p.cuenta.id, almacen_id, producto_id, saldo, p.cuenta.membresia_id],
        );
        await cliente.query(
          'INSERT INTO existencia(empresa_id,almacen_id,producto_id,cantidad) VALUES($1,$2,$3,$4)',
          [p.cuenta.id, almacen_id, producto_id, saldo],
        );
      }
    }
    assert.equal(ids.length, cantidad);
    return { almacen_id, ids };
  });
}
