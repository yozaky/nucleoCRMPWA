import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  fechaCalendarioEmpresa,
  notaVentaDetalleSchema,
  pagoDetalleSchema,
  panelResumenSchema,
} from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import { conPanel, cotizacionPanel, tareaPanel } from './panel-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';

/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function leer(p) {
  const r = await pedir('GET', 'panel/resumen', p.token);
  assert.equal(r.status, 200, await r.clone().text());
  return panelResumenSchema.parse(await r.json());
}

test('cinco indicadores exactos tras abonos, anticipo y cancelaciones por REST', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cl = await padre(p),
    cal = await conPanel(p, async (c) => c.calendario);
  const a = await nota(p, cl, '0.01', cal.fecha_corte),
    b = await nota(p, cl, '10.02', cal.fecha_corte);
  await nota(p, cl, '20.02', cal.periodo.inicio_mes_anterior);
  const r = await pagar(
    p,
    entrada(cl, {
      monto: '5.05',
      fecha_pago: cal.fecha_corte,
      aplicaciones: [
        { nota_venta_id: a.id, monto_aplicado: '0.01' },
        { nota_venta_id: b.id, monto_aplicado: '3.03' },
      ],
    }),
  );
  assert.equal(r.status, 201, await r.clone().text());
  const pago = pagoDetalleSchema.parse(await r.json());
  assert.equal(pago.pago.sin_aplicar, '2.01');
  for (const estado of ['enviada', 'aceptada', 'rechazada'])
    await cotizacionPanel(p, cl, cal.fecha_corte, estado, cal.fecha_corte);
  await tareaPanel(p, cl, cal.fecha_corte);
  await tareaPanel(p, cl, cal.fecha_corte, 'inicio', 'hecha');
  const stock = await productosStock(p, 2, '1.000', '1.000');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE producto SET stock_minimo=2 WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      stock.ids[0],
    ]),
  );
  const inicio = performance.now(),
    d = await leer(p),
    frio = performance.now() - inicio;
  const inicioCache = performance.now(),
    repetido = await leer(p),
    caliente = performance.now() - inicioCache;
  assert.deepEqual(repetido, d);
  assert.equal(d.ventas?.mes_actual, '10.03');
  assert.equal(d.ventas?.mes_anterior, '20.02');
  assert.equal(d.ventas?.variacion_pct, '-49.90');
  assert.equal(d.ventas?.serie.find((f) => f.fecha === cal.fecha_corte)?.total, '10.03');
  assert.deepEqual(d.cobranza, { pendiente: '27.01', vencida: '20.02' });
  assert.deepEqual(d.cotizaciones, {
    abiertas: 1,
    evaluadas_mes: 3,
    ganadas_mes: 1,
    cierre_pct: '33.33',
  });
  assert.deepEqual(d.inventario, { bajo_minimo: 1, alcance: 'todos' });
  assert.deepEqual(d.tareas, { hoy: 1, alcance: 'todos' });
  const saldo = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      cl,
    ]),
  );
  assert.equal(saldo.rows[0].saldo, '25.00');
  const bytes = Buffer.byteLength(JSON.stringify(d));
  assert.ok(bytes < 20_000);
  mkdirSync('tmp/lote-62', { recursive: true });
  writeFileSync(
    'tmp/lote-62/panel-medicion.json',
    JSON.stringify(
      {
        escenario: 'Tres notas, un pago, tres cotizaciones, dos productos y dos tareas sintéticos',
        generado_en: d.generado_en,
        bytes,
        dias: d.ventas?.serie.length,
        frio_ms: Math.round(frio * 100) / 100,
        cache_ms: Math.round(caliente * 100) / 100,
      },
      null,
      2,
    ) + '\n',
  );
  const cancelado = await pedir('POST', `pagos/${pago.pago.id}/cancelar`, p.token, {
    version: pago.pago.version,
    motivo_cancelacion: 'Devolución sintética integral',
  });
  assert.equal(cancelado.status, 200, await cancelado.clone().text());
  assert.deepEqual((await leer(p)).cobranza, { pendiente: '30.05', vencida: '20.02' });
  const detalle = await pedir('GET', `notas-venta/${a.id}`, p.token);
  assert.equal(detalle.status, 200, await detalle.clone().text());
  const actual = notaVentaDetalleSchema.parse(await detalle.json()).nota_venta;
  const cancelacion = await pedir('POST', `notas-venta/${a.id}/cancelar`, p.token, {
    version: actual.version,
    motivo_cancelacion: 'Venta sintética cancelada',
  });
  assert.equal(cancelacion.status, 200, await cancelacion.clone().text());
  const final = await leer(p);
  assert.equal(final.ventas?.mes_actual, '10.02');
  assert.equal(final.ventas?.variacion_pct, '-49.95');
  assert.deepEqual(final.cobranza, { pendiente: '30.04', vencida: '20.02' });
  assert.notEqual(final.generado_en, d.generado_en);
});

test('cambiar zona horaria invalida el día y el resumen que ya estaba en caché', async () => {
  const p = await iniciar('dueno', 'negocio'),
    antes = await leer(p);
  const ahora = await conPanel(p, async (c) => c.ahora);
  const zona = ['Pacific/Kiritimati', 'Etc/GMT+12'].find(
    (z) => fechaCalendarioEmpresa(ahora, z) !== antes.fecha_corte,
  );
  assert.ok(zona);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [p.cuenta.id, zona]),
  );
  const despues = await leer(p);
  assert.equal(despues.zona_horaria, zona);
  assert.equal(despues.fecha_corte, fechaCalendarioEmpresa(ahora, zona));
  assert.notEqual(despues.fecha_corte, antes.fecha_corte);
  assert.notEqual(despues.generado_en, antes.generado_en);
  assert.equal(despues.ventas?.serie.at(-1)?.fecha, despues.fecha_corte);
});
