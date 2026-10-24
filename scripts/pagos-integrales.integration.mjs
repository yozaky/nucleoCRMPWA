import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import {
  crearId,
  pagoDetalleSchema,
  estadoCuentaRespuestaSchema,
} from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
const { BitacoraService } = req('./dist/common/bitacora.service.js');
/** @typedef {Awaited<ReturnType<typeof iniciar>>} Contexto */
/** @param {Contexto} p @param {string} c */
async function cuenta(p, c) {
  const r = await pedir('GET', `clientes/${c}/estado-de-cuenta`, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  return estadoCuentaRespuestaSchema.parse(await r.json());
}
/** @param {Contexto} p @param {Response} r */
async function detalle(p, r) {
  assert.equal(r.status, 201, await r.clone().text());
  const d = pagoDetalleSchema.parse(await r.json());
  assert.equal(d.pago.empresa_id, p.cuenta.id);
  return d;
}
/** @param {Contexto} p @param {import('../packages/shared/dist/index.js').PagoDetalle} d */
async function cancelar(p, d) {
  const r = await pedir('POST', 'pagos/' + d.pago.id + '/cancelar', p.token, {
    version: d.pago.version,
    motivo_cancelacion: 'Devolución sintética de prueba',
  });
  assert.equal(r.status, 200, await r.clone().text());
  return pagoDetalleSchema.parse(await r.json());
}
test('tres notas, dos pagos, saldo a favor y cancelaciones conservan centavos e historial', async () => {
  const p = await iniciar(),
    c = await padre(p),
    a = await nota(p, c, '10.01'),
    b = await nota(p, c, '20.02'),
    n = await nota(p, c, '30.03');
  const uno = await detalle(
    p,
    await pagar(
      p,
      entrada(c, {
        monto: '12.03',
        aplicaciones: [
          { nota_venta_id: a.id, monto_aplicado: '10.01' },
          { nota_venta_id: b.id, monto_aplicado: '2.02' },
        ],
      }),
    ),
  );
  assert.equal((await cuenta(p, c)).saldo_actual, '48.03');
  const dos = await detalle(
    p,
    await pagar(
      p,
      entrada(c, {
        monto: '60.06',
        aplicaciones: [
          { nota_venta_id: b.id, monto_aplicado: '18.00' },
          { nota_venta_id: n.id, monto_aplicado: '30.03' },
        ],
      }),
    ),
  );
  assert.equal((await cuenta(p, c)).saldo_actual, '-12.03');
  const cancelado = await cancelar(p, uno);
  assert.equal(cancelado.aplicaciones.length, 2);
  assert.equal((await cuenta(p, c)).saldo_actual, '0.00');
  await cancelar(p, dos);
  const final = await cuenta(p, c);
  assert.equal(final.saldo_actual, '60.06');
  assert.ok(final.notas.every((n) => n.total_pagado === '0.00'));
  assert.ok(final.pagos.every((p) => p.estado === 'cancelado'));
  const historial = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM pago_aplicacion WHERE empresa_id=$1) aplicaciones,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='pago') auditorias",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(historial.rows, [{ aplicaciones: 4, auditorias: 4 }]);
});
test('claves distintas concurrentes no sobreaplican una nota ni consumen dos recibos', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '10.01'),
    e = entrada(c, {
      monto: '10.01',
      aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '10.01' }],
    });
  const r = await Promise.all([pagar(p, e), pagar(p, e)]);
  assert.deepEqual(r.map((r) => r.status).sort(), [201, 409]);
  const d = await cuenta(p, c);
  assert.equal(d.pagos.length, 1);
  assert.equal(d.pagos[0]?.folio_recibo, 'REC-000001');
  assert.equal(d.saldo_actual, '0.00');
  assert.equal(d.notas[0]?.total_pagado, '10.01');
});
test('falla de auditoría revierte registro, folio y cancelación junto con los saldos', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c),
    bitacora = app.get(BitacoraService),
    original = bitacora.registrar,
    e = entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] });
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría');
  };
  try {
    assert.equal((await pagar(p, e)).status, 500);
  } finally {
    bitacora.registrar = original;
  }
  assert.equal((await cuenta(p, c)).saldo_actual, '100.01');
  assert.equal((await cuenta(p, c)).pagos.length, 0);
  const d = await detalle(p, await pagar(p, e));
  assert.equal(d.pago.folio_recibo, 'REC-000001');
  bitacora.registrar = () => {
    throw new Error('Fallo sintético de auditoría');
  };
  try {
    assert.equal(
      (
        await pedir('POST', 'pagos/' + d.pago.id + '/cancelar', p.token, {
          version: d.pago.version,
          motivo_cancelacion: 'Fallo de prueba',
        })
      ).status,
      500,
    );
  } finally {
    bitacora.registrar = original;
  }
  const conservado = await cuenta(p, c);
  assert.equal(conservado.saldo_actual, '60.00');
  assert.equal(conservado.pagos[0]?.estado, 'aplicado');
  await cancelar(p, d);
  assert.equal((await cuenta(p, c)).saldo_actual, '100.01');
});
test('referencias de otra empresa y campos del servidor no crean pagos ni gastan folio', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    ca = await padre(a),
    cb = await padre(b),
    n = await nota(b, cb);
  assert.equal((await pagar(a, entrada(cb))).status, 404);
  assert.equal(
    (
      await pagar(
        a,
        entrada(ca, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '1.00' }] }),
      )
    ).status,
    404,
  );
  assert.equal((await pagar(a, entrada(ca, { comprobante_archivo_id: crearId() }))).status, 404);
  for (const campo of ['empresa_id', 'registrado_por', 'id', 'monto_aplicado'])
    assert.equal((await pagar(a, { ...entrada(ca), [campo]: crearId() })).status, 400);
  const d = await detalle(a, await pagar(a, entrada(ca)));
  assert.equal(d.pago.folio_recibo, 'REC-000001');
  assert.equal((await cuenta(a, ca)).pagos.length, 1);
  assert.equal((await pedir('GET', `clientes/${cb}/estado-de-cuenta`, a.token)).status, 404);
});
test('agregados mayores que una fila y cancelación fuera de rango conservan atomicidad', async () => {
  const p = await iniciar(),
    c = await padre(p),
    maximo = '999999999999.99';
  const pago = await detalle(p, await pagar(p, entrada(c, { monto: maximo })));
  assert.equal((await pagar(p, entrada(c, { monto: '0.01' }))).status, 409);
  const a = await nota(p, c, maximo);
  await nota(p, c, maximo);
  const d = await cuenta(p, c);
  assert.equal(d.saldo_notas, '1999999999999.98');
  assert.equal(d.saldo_actual, maximo);
  const r = await pedir('POST', 'pagos/' + pago.pago.id + '/cancelar', p.token, {
    version: pago.pago.version,
    motivo_cancelacion: 'Fuera de rango',
  });
  assert.equal(r.status, 409);
  assert.equal((await cuenta(p, c)).pagos[0]?.estado, 'aplicado');
  assert.equal(
    (
      await pedir('POST', 'notas-venta/' + a.id + '/cancelar', p.token, {
        version: a.version,
        motivo_cancelacion: 'Reducir saldo de prueba',
      })
    ).status,
    200,
  );
  await cancelar(p, pago);
  assert.equal((await cuenta(p, c)).saldo_actual, maximo);
});
