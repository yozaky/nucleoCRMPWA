import assert from 'node:assert/strict';
import { iniciar, padre, pedir } from './crm-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { crearId, syncPushRespuestaSchema } from '../packages/shared/dist/index.js';
/** @param {string} rol @param {number} cantidad */
export async function escenarioEmision(rol = 'dueno', cantidad = 1) {
  const p = await iniciar(
    /** @type {'dueno'|'vendedor'|'contador'|'caja_almacen'} */ (rol),
    'negocio',
  );
  const c = await padre(p),
    s = await productosStock(p, cantidad, '1.000', '5.001');
  const r = await pedir('POST', 'notas-venta', p.token, {
    cliente_id: c,
    almacen_id: s.almacen_id,
    fecha_emision: '2026-10-25',
    condicion_pago: 'contado',
    partidas: s.ids.map((producto_id, orden) => ({
      producto_id,
      orden,
      descripcion: 'Artículo sintético',
      unidad: 'pza',
      cantidad: '1.001',
      precio_unitario: '10.01',
      precio_incluye_iva: false,
      descuento_pct: '0',
      tasa_impuesto: '0.16',
    })),
  });
  assert.equal(r.status, 201, await r.clone().text());
  const d = await r.json();
  return {
    ...p,
    c,
    s,
    d,
    op: {
      op_id: crearId(),
      entidad: 'nota_venta',
      entidad_id: String(d.nota_venta.id),
      tipo: 'nota_venta.emitir',
      base_version: 1,
      datos: {},
      creada_en: new Date().toISOString(),
    },
  };
}
/** @param {string} token @param {unknown[]} operaciones */
export async function pushEmision(token, operaciones) {
  const r = await pedir('POST', 'sync/push', token, { operaciones });
  assert.equal(r.status, 200, await r.clone().text());
  return syncPushRespuestaSchema.parse(await r.json()).resultados;
}
