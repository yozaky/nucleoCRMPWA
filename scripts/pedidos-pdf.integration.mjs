import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { iniciar, padre, pedir, error } from './crm-fixture.mjs';
import { pedidoDetalleSchema } from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function crear(p) {
  const r = await pedir('POST', 'pedidos', p.token, {
    cliente_id: await padre(p),
    fecha_pedido: '2026-10-21',
    entrega_estimada: '2026-10-25',
    notas: 'RESERVADO SINTETICO',
    partidas: [
      {
        orden: 0,
        descripcion: 'Pedido sintético con acentos: México',
        unidad: 'Pieza',
        cantidad: '1.500',
        precio_unitario: '0.03',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  });
  assert.equal(r.status, 201, await r.clone().text());
  return pedidoDetalleSchema.parse(await r.json());
}
test('pedido PDF privado completo, sin cambiar versión', async () => {
  const p = await iniciar(),
    d = await crear(p),
    r = await pedir('GET', `pedidos/${d.pedido.id}/pdf`, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="PED-000001.pdf"');
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.subarray(0, 5).toString(), '%PDF-');
  assert.match(b.toString('latin1'), /%%EOF\s*$/);
  await writeFile(new URL('../tmp/pedido-api48.pdf', import.meta.url), b);
  const c = await pedir('GET', `pedidos/${d.pedido.id}`, p.token);
  assert.equal(pedidoDetalleSchema.parse(await c.json()).pedido.version, 1);
});
test('pedido PDF impide leer otra empresa y rechaza Caja', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    c = await iniciar('caja_almacen', 'negocio'),
    d = await crear(a);
  await error(await pedir('GET', `pedidos/${d.pedido.id}/pdf`, b.token), 404, 'NO_ENCONTRADO');
  await error(await pedir('GET', `pedidos/${d.pedido.id}/pdf`, c.token), 403, 'SIN_PERMISO');
});
