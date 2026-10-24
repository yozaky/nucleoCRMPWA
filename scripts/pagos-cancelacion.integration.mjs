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
test('cancelar conserva abonos históricos, restaura saldo y habilita cancelar la nota', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c),
    clave = crearId(),
    e = entrada(c, {
      monto: '120.03',
      aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '100.01' }],
    });
  const r = await pagar(p, e, clave);
  assert.equal(r.status, 201);
  const pago = pagoDetalleSchema.parse(await r.json());
  const actual = notaVentaDetalleSchema.parse(
    await (await pedir('GET', 'notas-venta/' + n.id, p.token)).json(),
  ).nota_venta;
  await error(
    await pedir('POST', 'notas-venta/' + n.id + '/cancelar', p.token, {
      version: actual.version,
      motivo_cancelacion: 'Cancelación sintética',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const cancelado = await pedir('POST', 'pagos/' + pago.pago.id + '/cancelar', p.token, {
    version: pago.pago.version,
    motivo_cancelacion: 'Se devolvió el pago',
  });
  assert.equal(cancelado.status, 200, await cancelado.clone().text());
  const d = pagoDetalleSchema.parse(await cancelado.json());
  assert.equal(d.pago.estado, 'cancelado');
  assert.equal(d.pago.sin_aplicar, '0.00');
  assert.equal(d.aplicaciones[0]?.monto_aplicado, '100.01');
  const restaurada = notaVentaDetalleSchema.parse(
    await (await pedir('GET', 'notas-venta/' + n.id, p.token)).json(),
  ).nota_venta;
  assert.equal(restaurada.saldo, '100.01');
  assert.equal(restaurada.total_pagado, '0.00');
  const saldo = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal(saldo.rows[0].saldo, '100.01');
  await error(
    await pedir('POST', 'pagos/' + d.pago.id + '/cancelar', p.token, {
      version: pago.pago.version,
      motivo_cancelacion: 'Repetición',
    }),
    409,
    'VERSION_CONFLICT',
  );
  const repetida = await pagar(p, e, clave);
  assert.equal(repetida.status, 201);
  assert.equal(pagoDetalleSchema.parse(await repetida.json()).pago.estado, 'cancelado');
  assert.equal(
    (
      await pedir('POST', 'notas-venta/' + n.id + '/cancelar', p.token, {
        version: restaurada.version,
        motivo_cancelacion: 'Cancelación sintética',
      })
    ).status,
    200,
  );
});
test('cancelar un abono conserva otros pagos activos y rechaza versión o motivo inválido', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c),
    e = entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] });
  const a = pagoDetalleSchema.parse(await (await pagar(p, e)).json());
  await pagar(p, e);
  await error(
    await pedir('POST', 'pagos/' + a.pago.id + '/cancelar', p.token, {
      version: 999,
      motivo_cancelacion: 'Versión vieja',
    }),
    409,
    'VERSION_CONFLICT',
  );
  assert.equal(
    (
      await pedir('POST', 'pagos/' + a.pago.id + '/cancelar', p.token, {
        version: a.pago.version,
        motivo_cancelacion: 'x'.repeat(1001),
      })
    ).status,
    400,
  );
  const r = await pedir('POST', 'pagos/' + a.pago.id + '/cancelar', p.token, {
    version: a.pago.version,
    motivo_cancelacion: 'Abono devuelto',
  });
  assert.equal(r.status, 200, await r.clone().text());
  const d = notaVentaDetalleSchema.parse(
    await (await pedir('GET', 'notas-venta/' + n.id, p.token)).json(),
  );
  assert.equal(d.nota_venta.total_pagado, '40.01');
  assert.equal(d.nota_venta.saldo, '60.00');
});
test('Caja y Contador no cancelan, ni un dueño consulta o cancela pagos de otra empresa', async () => {
  const p = await iniciar(),
    c = await padre(p),
    d = pagoDetalleSchema.parse(await (await pagar(p, entrada(c))).json());
  const ajeno = await iniciar();
  assert.equal(
    (
      await pedir('POST', 'pagos/' + d.pago.id + '/cancelar', ajeno.token, {
        version: d.pago.version,
        motivo_cancelacion: 'Pago ajeno',
      })
    ).status,
    404,
  );
  for (const rol of /** @type {const} */ (['caja_almacen', 'contador'])) {
    const a = await iniciar(rol, 'negocio');
    assert.equal(
      (
        await pedir('POST', 'pagos/' + d.pago.id + '/cancelar', a.token, {
          version: d.pago.version,
          motivo_cancelacion: 'Sin permiso',
        })
      ).status,
      403,
    );
  }
});
