import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  crearId,
  pagoDetalleSchema,
  notaVentaDetalleSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
test('abono de centavos, varias notas y excedente recalculan saldos en una transacción', async () => {
  const p = await iniciar(),
    c = await padre(p),
    a = await nota(p, c, '10.01'),
    b = await nota(p, c, '20.02');
  const e = entrada(c, {
    monto: '40.04',
    aplicaciones: [
      { nota_venta_id: a.id, monto_aplicado: '10.01' },
      { nota_venta_id: b.id, monto_aplicado: '10.02' },
    ],
  });
  const r = await pagar(p, e);
  assert.equal(r.status, 201, await r.clone().text());
  const d = pagoDetalleSchema.parse(await r.json());
  assert.equal(d.pago.folio_recibo, 'REC-000001');
  assert.equal(d.pago.monto_aplicado, '20.03');
  assert.equal(d.pago.sin_aplicar, '20.01');
  const na = notaVentaDetalleSchema.parse(
    await (await pedir('GET', 'notas-venta/' + a.id, p.token)).json(),
  );
  const nb = notaVentaDetalleSchema.parse(
    await (await pedir('GET', 'notas-venta/' + b.id, p.token)).json(),
  );
  assert.equal(na.nota_venta.estatus_cobro, 'pagada');
  assert.equal(nb.nota_venta.saldo, '10.00');
  const saldo = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal(saldo.rows[0].saldo, '-10.01');
  const nueva = await nota(p, c, '2.01');
  const saldo2 = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal(saldo2.rows[0].saldo, '-8.00');
  assert.equal(
    (
      await pedir('POST', 'notas-venta/' + nueva.id + '/cancelar', p.token, {
        version: nueva.version,
        motivo_cancelacion: 'Prueba de saldo a favor',
      })
    ).status,
    200,
  );
  const saldo3 = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal(saldo3.rows[0].saldo, '-10.01');
});
test('dos solicitudes concurrentes con la misma clave crean un recibo y un abono', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c),
    clave = crearId(),
    e = entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] });
  const respuestas = await Promise.all([pagar(p, e, clave), pagar(p, e, clave)]);
  const ids = [];
  for (const r of respuestas) {
    assert.equal(r.status, 201, await r.clone().text());
    ids.push(pagoDetalleSchema.parse(await r.json()).pago.id);
  }
  assert.equal(ids[0], ids[1]);
  await error(await pagar(p, { ...e, monto: '40.02' }, clave), 409, 'ESTADO_INVALIDO');
  const cuenta = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int n FROM pago_aplicacion WHERE empresa_id=$1', [p.cuenta.id]),
  );
  assert.equal(cuenta.rows[0].n, 1);
});
test('un abono excesivo o una nota ajena no consume folio ni conserva pagos', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '1.01'),
    otro = await padre(p),
    ajena = await nota(p, otro);
  await error(
    await pagar(p, entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '2.00' }] })),
    409,
    'ESTADO_INVALIDO',
  );
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, { aplicaciones: [{ nota_venta_id: ajena.id, monto_aplicado: '1.00' }] }),
      )
    ).status,
    404,
  );
  await error(await pagar(p, entrada(c), ''), 400, 'VALIDACION');
  const r = await pagar(p, entrada(c));
  assert.equal(r.status, 201);
  assert.equal(pagoDetalleSchema.parse(await r.json()).pago.folio_recibo, 'REC-000001');
});
test('Caja cobra, Contador no y Vendedor requiere configuración y notas propias', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'contador', 'vendedor'])) {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p);
    const r = await pagar(p, entrada(c));
    assert.equal(r.status, rol === 'caja_almacen' ? 201 : 403, await r.clone().text());
    if (rol === 'vendedor') {
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE membresia SET puede_cobrar=true WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          p.cuenta.membresia_id,
        ]),
      );
      const n = await nota(p, c),
        ok = await pagar(
          p,
          entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
        );
      assert.equal(ok.status, 201, await ok.clone().text());
    }
  }
});
