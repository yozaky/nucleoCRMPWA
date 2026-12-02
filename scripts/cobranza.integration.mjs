import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cobranzaResumenSchema,
  cobranzaVencidasSchema,
  crearId,
  estadoCuentaRespuestaSchema,
  pagoDetalleSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
test('separa saldos en MXN y USD y rechaza aplicar un mismo cobro en ambas monedas', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const pesos = await nota(p, c, '20.50');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET moneda='USD' WHERE id=$1", [p.cuenta.id]),
  );
  const dolares = await nota(p, c, '65.20');
  assert.equal(dolares.moneda, 'USD');
  const aplicaciones = [pesos, dolares].map((n) => ({
    nota_venta_id: n.id,
    monto_aplicado: '1.10',
  }));
  assert.equal((await pagar(p, entrada(c, { monto: '2.20', aplicaciones }))).status, 409);
  const abono = await pagar(
    p,
    entrada(c, { monto: '1.10', aplicaciones: aplicaciones.slice(0, 1) }),
  );
  assert.equal(abono.status, 201, await abono.clone().text());
  assert.equal(pagoDetalleSchema.parse(await abono.json()).pago.moneda, 'MXN');
  for (const [consulta, moneda, saldo] of /** @type {const} */ ([
    ['', 'USD', '65.20'],
    ['?moneda=MXN', 'MXN', '19.40'],
  ])) {
    const r = await pedir('GET', `clientes/${c}/estado-de-cuenta${consulta}`, p.token);
    const cuenta = estadoCuentaRespuestaSchema.parse(await r.json());
    assert.equal(cuenta.moneda, moneda);
    assert.equal(cuenta.saldo_actual, saldo);
    assert.equal(cuenta.notas.length, 1);
    const resumen = await pedir('GET', 'cobranza/resumen' + consulta, p.token);
    assert.equal(cobranzaResumenSchema.parse(await resumen.json()).saldo_clientes, saldo);
  }
});
test('resumen suma centavos, saldo a favor y vencidas según fecha de la empresa', async () => {
  const p = await iniciar(),
    c = await padre(p),
    otro = await padre(p);
  await nota(p, c, '10.01');
  await pagar(p, entrada(c, { monto: '20.02' }));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en) SELECT $1,$2,'NV-000002','emitida',(now() AT TIME ZONE zona_horaria)::date-2,(now() AT TIME ZONE zona_horaria)::date-1,5.03,5.03,5.03,$3,1,now() FROM empresa WHERE id=$1",
      [p.cuenta.id, otro, crearId()],
    ),
  );
  const r = await pedir('GET', 'cobranza/resumen?limit=1', p.token);
  assert.equal(r.status, 200, await r.clone().text());
  const d = cobranzaResumenSchema.parse(await r.json());
  assert.equal(d.total_notas_pendientes, '15.04');
  assert.equal(d.saldo_a_favor, '20.02');
  assert.equal(d.saldo_clientes, '-4.98');
  assert.ok(d.siguiente_cursor);
  assert.equal(d.datos.length, 1);
  const s = cobranzaResumenSchema.parse(
    await (
      await pedir('GET', 'cobranza/resumen?limit=1&cursor=' + d.siguiente_cursor, p.token)
    ).json(),
  );
  assert.equal(s.datos.length, 1);
  assert.equal(s.saldo_clientes, d.saldo_clientes);
  const v = await pedir('GET', 'cobranza/vencidas', p.token);
  assert.equal(v.status, 200, await v.clone().text());
  const vencidas = cobranzaVencidasSchema.parse(await v.json());
  const n = vencidas.datos.find((n) => n.cliente_id === otro);
  assert.equal(n?.dias_vencidos, 1);
  assert.equal(n?.estatus_cobro, 'vencida');
  assert.equal(n?.saldo, '5.03');
  assert.ok(!JSON.stringify(vencidas).includes('costo'));
});
test('consultas agregadas respetan empresa, rol, búsqueda y capacidad', async () => {
  const a = await iniciar(),
    c = await padre(a);
  await nota(a, c, '999.99');
  for (const rol of /** @type {const} */ (['dueno', 'vendedor', 'caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio');
    const r = await pedir('GET', 'cobranza/resumen', p.token);
    assert.equal(r.status, 200, await r.clone().text());
    const d = cobranzaResumenSchema.parse(await r.json());
    assert.equal(d.datos.length, 0);
    assert.equal(d.total_notas_pendientes, '0.00');
    assert.equal(d.alcance, rol === 'vendedor' ? 'propios' : 'todos');
    const v = await pedir('GET', 'cobranza/vencidas', p.token);
    assert.equal(cobranzaVencidasSchema.parse(await v.json()).datos.length, 0);
  }
  const filtro = await pedir('GET', 'cobranza/resumen?q=sincoincidencia', a.token);
  assert.equal(cobranzaResumenSchema.parse(await filtro.json()).saldo_clientes, '0.00');
});
test('el plan gratis no habilita resumen ni notas vencidas', async () => {
  const g = await iniciar('dueno', 'gratis');
  assert.equal((await pedir('GET', 'cobranza/resumen', g.token)).status, 403);
  assert.equal((await pedir('GET', 'cobranza/vencidas', g.token)).status, 403);
});
