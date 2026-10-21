import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { iniciar, padre, pedir, error } from './crm-fixture.mjs';
import { notaVentaDetalleSchema } from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function crear(p) {
  const r = await pedir('POST', 'notas-venta', p.token, {
    cliente_id: await padre(p),
    fecha_emision: '2026-10-21',
    condicion_pago: 'contado',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético con acentos: México',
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
  return notaVentaDetalleSchema.parse(await r.json());
}
test('nota PDF privado completo, sin cambiar versión', async () => {
  const p = await iniciar(),
    d = await crear(p),
    r = await pedir('GET', `notas-venta/${d.nota_venta.id}/pdf`, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="NV-000001.pdf"');
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.subarray(0, 5).toString(), '%PDF-');
  assert.match(b.toString('latin1'), /%%EOF\s*$/);
  await writeFile(new URL('../tmp/nota-api48.pdf', import.meta.url), b);
  const c = await pedir('GET', `notas-venta/${d.nota_venta.id}`, p.token);
  assert.equal(notaVentaDetalleSchema.parse(await c.json()).nota_venta.version, 1);
});
test('nota PDF impide leer otra empresa y autoriza Caja', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    c = await iniciar('caja_almacen', 'negocio'),
    d = await crear(a);
  await error(
    await pedir('GET', `notas-venta/${d.nota_venta.id}/pdf`, b.token),
    404,
    'NO_ENCONTRADO',
  );
  await error(
    await pedir('GET', `notas-venta/${d.nota_venta.id}/pdf`, c.token),
    404,
    'NO_ENCONTRADO',
  );
  const propia = await crear(c);
  assert.equal(
    (await pedir('GET', `notas-venta/${propia.nota_venta.id}/pdf`, c.token)).status,
    200,
  );
});
