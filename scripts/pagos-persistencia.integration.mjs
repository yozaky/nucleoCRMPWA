import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, notaVentaDetalleSchema } from '../packages/shared/dist/index.js';
import { cliente, origen } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @param {Contexto} p @param {string} c @param {{aplicado?:string,monto?:string,clave?:string,folio?:string}} [opciones] */
async function insertarPago(p, c, opciones = {}) {
  const r = await cliente.query(
    "INSERT INTO pago(empresa_id,cliente_id,folio_recibo,metodo_clave,fecha_pago,monto,monto_aplicado,clave_idempotencia,solicitud_hash,creado_por,registrado_por) VALUES($1,$2,$3,'efectivo','2026-10-24',$4,$5,$6,$7,$8,$8) RETURNING id,empresa_id,folio_recibo,monto,monto_aplicado,version",
    [
      p.cuenta.id,
      c,
      opciones.folio ?? 'REC-' + crearId(),
      opciones.monto ?? '100.00',
      opciones.aplicado ?? '0.00',
      opciones.clave ?? crearId(),
      'a'.repeat(64),
      p.cuenta.membresia_id,
    ],
  );
  return /** @type {{id:string,empresa_id:string,folio_recibo:string,monto:string,monto_aplicado:string,version:number}} */ (
    r.rows[0]
  );
}
/** @param {Contexto} p @param {string} c */
async function notaEmitida(p, c) {
  const r = await pedir('POST', 'notas-venta', p.token, {
    cliente_id: c,
    condicion_pago: 'contado',
    fecha_emision: '2026-10-24',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '100.00',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0',
        exento: true,
      },
    ],
  });
  assert.equal(r.status, 201, await r.clone().text());
  const n = notaVentaDetalleSchema.parse(await r.json()).nota_venta;
  const e = await fetch(`${origen.replace(/\/auth$/, '')}/notas-venta/${n.id}/emitir`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${p.token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': crearId(),
    },
    body: JSON.stringify({ version: n.version }),
  });
  assert.equal(e.status, 200, await e.clone().text());
  return notaVentaDetalleSchema.parse(await e.json()).nota_venta;
}
/** @param {Contexto} p @param {string} pago @param {string} nota @param {string} monto */
function aplicar(p, pago, nota, monto) {
  return cliente.query(
    'INSERT INTO pago_aplicacion(empresa_id,pago_id,nota_venta_id,monto_aplicado,creado_por) VALUES($1,$2,$3,$4,$5) RETURNING id',
    [p.cuenta.id, pago, nota, monto, p.cuenta.membresia_id],
  );
}
test('pagos y aplicaciones fuerzan RLS, índices por empresa y privilegios históricos mínimos', async () => {
  const r = await cliente.query(
    "SELECT relname,relrowsecurity,relforcerowsecurity,has_table_privilege(current_user,oid,'DELETE') puede_borrar,has_table_privilege(current_user,oid,'UPDATE') puede_editar FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('pago','pago_aplicacion') ORDER BY relname",
  );
  assert.deepEqual(r.rows, [
    {
      relname: 'pago',
      relrowsecurity: true,
      relforcerowsecurity: true,
      puede_borrar: false,
      puede_editar: true,
    },
    {
      relname: 'pago_aplicacion',
      relrowsecurity: true,
      relforcerowsecurity: true,
      puede_borrar: false,
      puede_editar: false,
    },
  ]);
  const indices = await cliente.query(
    "SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename IN ('pago','pago_aplicacion')",
  );
  assert.ok(indices.rows.length >= 12);
  assert.ok(indices.rows.every((f) => /\(empresa_id(?:,|\))/.test(f.indexdef)));
});
test('el pago conserva UUID, centavos, versión e idempotencia separada por empresa', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    c = await padre(a),
    d = await padre(b),
    clave = crearId();
  const pago = await enEmpresa(a.cuenta.id, () =>
    insertarPago(a, c, { monto: '0.01', clave, folio: 'REC-000001' }),
  );
  assert.equal(pago.monto, '0.01');
  assert.equal(pago.version, 1);
  await enEmpresa(b.cuenta.id, () => insertarPago(b, d, { clave, folio: 'REC-000001' }));
  const propia = await enEmpresa(a.cuenta.id, () => cliente.query('SELECT id FROM pago'));
  assert.deepEqual(propia.rows, [{ id: pago.id }]);
  assert.equal(
    (await cliente.query('SELECT count(*)::int cantidad FROM pago')).rows[0].cantidad,
    0,
  );
  await assert.rejects(
    enEmpresa(a.cuenta.id, () => insertarPago(a, c, { clave })),
    { code: '23505' },
  );
  await assert.rejects(
    enEmpresa(a.cuenta.id, () => insertarPago(a, c, { folio: 'REC-000001' })),
    { code: '23505' },
  );
  await assert.rejects(
    enEmpresa(a.cuenta.id, () => insertarPago(a, d)),
    { code: '23503' },
  );
  await assert.rejects(
    enEmpresa(a.cuenta.id, () => insertarPago(b, d)),
    { code: '42501' },
  );
});
test('pago, aplicación y abonos de nota se confirman juntos y conservan el histórico al cancelar', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await notaEmitida(p, c);
  const pago = await enEmpresa(p.cuenta.id, async () => {
    const pago = await insertarPago(p, c, { monto: '50.00', aplicado: '40.00' });
    await aplicar(p, pago.id, n.id, '40.00');
    await cliente.query(
      "UPDATE nota_venta SET total_pagado=40,saldo=60,estatus_cobro='parcial' WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, n.id],
    );
    await cliente.query('UPDATE cliente SET saldo_cache=60 WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]);
    return pago;
  });
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE pago_aplicacion SET monto_aplicado=1 WHERE empresa_id=$1', [
        p.cuenta.id,
      ]),
    ),
    { code: '42501' },
  );
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query('DELETE FROM pago WHERE empresa_id=$1', [p.cuenta.id]),
    ),
    { code: '42501' },
  );
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE pago SET monto=99 WHERE empresa_id=$1', [p.cuenta.id]),
    ),
    { code: '23514' },
  );
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "UPDATE pago SET estado='cancelado',monto_aplicado=0,cancelado_en=now(),motivo_cancelacion='Cancelación sintética' WHERE empresa_id=$1",
      [p.cuenta.id],
    );
    await cliente.query(
      "UPDATE nota_venta SET total_pagado=0,saldo=100,estatus_cobro='pendiente' WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, n.id],
    );
    await cliente.query('UPDATE cliente SET saldo_cache=100 WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]);
  });
  const final = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT p.estado,p.version,a.monto_aplicado FROM pago p JOIN pago_aplicacion a ON a.empresa_id=p.empresa_id AND a.pago_id=p.id WHERE p.empresa_id=$1 AND p.id=$2',
      [p.cuenta.id, pago.id],
    ),
  );
  assert.deepEqual(final.rows, [{ estado: 'cancelado', version: 2, monto_aplicado: '40.00' }]);
  await assert.rejects(
    enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "UPDATE pago SET estado='aplicado',cancelado_en=NULL,motivo_cancelacion=NULL WHERE empresa_id=$1",
        [p.cuenta.id],
      ),
    ),
    { code: '23514' },
  );
});
test('una diferencia de aplicaciones o saldo rechaza y revierte toda la transacción', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await notaEmitida(p, c);
  await assert.rejects(
    enEmpresa(p.cuenta.id, () => insertarPago(p, c, { aplicado: '1.00' })),
    { code: '23514' },
  );
  await assert.rejects(
    enEmpresa(p.cuenta.id, async () => {
      const pago = await insertarPago(p, c, { aplicado: '40.00' });
      await aplicar(p, pago.id, n.id, '40.00');
    }),
    { code: '23514' },
  );
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT (SELECT count(*)::int FROM pago) pagos,(SELECT count(*)::int FROM pago_aplicacion) aplicaciones',
    ),
  );
  assert.deepEqual(filas.rows, [{ pagos: 0, aplicaciones: 0 }]);
});
test('una aplicación no cruza clientes y solo admite notas emitidas', async () => {
  const p = await iniciar(),
    a = await padre(p),
    b = await padre(p),
    n = await notaEmitida(p, b);
  await assert.rejects(
    enEmpresa(p.cuenta.id, async () => {
      const pago = await insertarPago(p, a, { aplicado: '1.00' });
      await aplicar(p, pago.id, n.id, '1.00');
    }),
    { code: '23514' },
  );
  const borrador = await pedir('POST', 'notas-venta', p.token, {
    cliente_id: a,
    fecha_emision: '2026-10-24',
    condicion_pago: 'contado',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1',
        precio_unitario: '1',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0',
        exento: true,
      },
    ],
  });
  assert.equal(borrador.status, 201);
  const id = notaVentaDetalleSchema.parse(await borrador.json()).nota_venta.id;
  await assert.rejects(
    enEmpresa(p.cuenta.id, async () => {
      const pago = await insertarPago(p, a, { aplicado: '1.00' });
      await aplicar(p, pago.id, id, '1.00');
    }),
    { code: '23514' },
  );
});
test('los importes de pago rechazan cero, negativos y desbordamientos en PostgreSQL', async () => {
  const p = await iniciar(),
    c = await padre(p);
  for (const monto of ['0', '-0.01', 'NaN'])
    await assert.rejects(
      enEmpresa(p.cuenta.id, () => insertarPago(p, c, { monto })),
      { code: '23514' },
    );
  await assert.rejects(
    enEmpresa(p.cuenta.id, () => insertarPago(p, c, { monto: '1000000000000.00' })),
    { code: '22003' },
  );
});
