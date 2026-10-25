import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  movimientoRespuestaSchema,
  notaVentaDetalleSchema,
} from '../packages/shared/dist/index.js';
import { cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
test('reverso conserva original, compensa cantidad y costo y se confirma una sola vez', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '1.000', '2.001');
  const r = await moverStock(p, 'entradas', {
    almacen_id: s.almacen_id,
    producto_id: s.ids[0],
    cantidad: '1.001',
    costo_unitario: '2.10',
    motivo: 'Entrada por corregir',
  });
  assert.equal(r.status, 201);
  const original = movimientoRespuestaSchema.parse(await r.json()),
    clave = crearId(),
    e = { movimiento_id: original.id, motivo: 'Corregir captura sintética' };
  const a = await moverStock(p, 'reversos', e, clave);
  assert.equal(a.status, 201, await a.clone().text());
  const reverso = movimientoRespuestaSchema.parse(await a.json());
  assert.equal(reverso.cantidad, '-1.001');
  assert.equal(reverso.costo_unitario, '2.10');
  assert.equal(reverso.revierte_a, original.id);
  const b = await moverStock(p, 'reversos', e, clave);
  assert.equal(b.status, 201);
  assert.deepEqual(await b.json(), reverso);
  await error(await moverStock(p, 'reversos', e), 409, 'ESTADO_INVALIDO');
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT cantidad::text FROM movimiento_inventario WHERE empresa_id=$1 AND id=$2',
      [p.cuenta.id, original.id],
    ),
  );
  assert.equal(filas.rows[0].cantidad, '1.001');
  const stock = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(stock.rows[0].cantidad, '2.001');
});
test('caja puede revertir una merma y no recibe costos; otra empresa no accede', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    s = await productosStock(p, 1, '0.000', '1.001'),
    r = await moverStock(p, 'mermas', {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Merma por corregir',
    });
  assert.equal(r.status, 201);
  const original = movimientoRespuestaSchema.parse(await r.json()),
    e = { movimiento_id: original.id, motivo: 'Revisión de merma' };
  const b = await iniciar('dueno', 'negocio');
  await error(await moverStock(b, 'reversos', e), 404, 'NO_ENCONTRADO');
  const a = await moverStock(p, 'reversos', e);
  assert.equal(a.status, 201);
  const d = movimientoRespuestaSchema.parse(await a.json());
  assert.equal(d.cantidad, '0.001');
  assert.equal('costo_unitario' in d, false);
  await error(await moverStock(p, 'reversos', { ...e, cantidad: '9' }), 400, 'VALIDACION');
});
test('un reverso no puede crear stock negativo si la entrada ya se consumió', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '1',
      motivo: 'Entrada sintética',
    },
    r = await moverStock(p, 'entradas', e);
  assert.equal(r.status, 201);
  const original = movimientoRespuestaSchema.parse(await r.json());
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
  );
  assert.equal((await moverStock(p, 'salidas', { ...e, motivo: 'Salida consumida' })).status, 201);
  await error(
    await moverStock(p, 'reversos', { movimiento_id: original.id, motivo: 'Intento de reverso' }),
    409,
    'ESTADO_INVALIDO',
  );
  const stock = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(stock.rows[0].cantidad, '0.000');
});
test('la venta se revierte al cancelar su nota, nunca por el endpoint manual', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '0.000', '2.000'),
    c = await padre(p),
    r = await pedir('POST', 'notas-venta', p.token, {
      cliente_id: c,
      almacen_id: s.almacen_id,
      fecha_emision: '2026-10-25',
      condicion_pago: 'contado',
      partidas: [
        {
          orden: 0,
          producto_id: s.ids[0],
          descripcion: 'Artículo sintético',
          unidad: 'Pieza',
          cantidad: '1',
          precio_unitario: '10.01',
          precio_incluye_iva: false,
          descuento_pct: '0',
          tasa_impuesto: '0.16',
        },
      ],
    });
  assert.equal(r.status, 201, await r.clone().text());
  const borrador = notaVentaDetalleSchema.parse(await r.json());
  const emision = await fetch(
    origen.replace(/\/auth$/, '') + '/notas-venta/' + borrador.nota_venta.id + '/emitir',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + p.token,
        'Content-Type': 'application/json',
        'Idempotency-Key': crearId(),
      },
      body: JSON.stringify({ version: borrador.nota_venta.version }),
    },
  );
  assert.equal(emision.status, 200, await emision.clone().text());
  const nota = notaVentaDetalleSchema.parse(await emision.json());
  const m = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT id FROM movimiento_inventario WHERE empresa_id=$1 AND ref_tipo='nota_venta' AND ref_id=$2",
      [p.cuenta.id, nota.nota_venta.id],
    ),
  );
  assert.ok(m.rows[0]);
  await error(
    await moverStock(p, 'reversos', {
      movimiento_id: String(m.rows[0].id),
      motivo: 'Intento de venta',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const cancelar = await pedir('POST', 'notas-venta/' + nota.nota_venta.id + '/cancelar', p.token, {
    version: nota.nota_venta.version,
    motivo_cancelacion: 'Cancelación sintética autorizada',
  });
  assert.equal(cancelar.status, 200, await cancelar.clone().text());
  const stock = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(stock.rows[0].cantidad, '2.000');
});
