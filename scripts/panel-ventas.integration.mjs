import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { conPanel, ventasPanel, notaPanel } from './panel-fixture.mjs';
test('ventas suma centavos y separa mes anterior, días sin venta, borradores y bajas', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cl = await padre(p);
  const cal = await conPanel(p, async (c) => c.calendario);
  await notaPanel(p, cl, '20.02', cal.periodo.inicio_mes_anterior);
  await notaPanel(p, cl, '10.01', cal.periodo.inicio_mes);
  await notaPanel(p, cl, '0.02', cal.fecha_corte);
  await notaPanel(p, cl, '999.99', cal.fecha_corte, p.cuenta.membresia_id, true);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,folio,fecha_emision,subtotal,total) VALUES($1,$2,'NV-BORRADOR',$3,888.88,888.88)",
      [p.cuenta.id, cl, cal.fecha_corte],
    );
  });
  const v = await conPanel(p, ventasPanel);
  assert.ok(v);
  assert.equal(v.mes_actual, '10.03');
  assert.equal(v.mes_anterior, '20.02');
  assert.equal(v.variacion_pct, '-49.90');
  assert.equal(v.serie.length, cal.dias.length);
  assert.ok(v.serie.some((d) => d.total === '0.00') || cal.dias.length < 3);
});
test('ventas no mezcla empresas ni documentos ajenos aunque vendedor vea todos los clientes', async () => {
  const a = await iniciar('dueno', 'negocio'),
    ca = await padre(a),
    fecha = await conPanel(a, async (c) => c.calendario.fecha_corte);
  await notaPanel(a, ca, '999.99', fecha);
  const p = await iniciar('vendedor', 'negocio'),
    cl = await padre(p);
  await notaPanel(p, cl, '1.01', fecha);
  await notaPanel(p, cl, '777.77', fecha, null);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]),
  );
  assert.equal((await conPanel(p, ventasPanel))?.mes_actual, '1.01');
  assert.equal((await conPanel(p, ventasPanel))?.variacion_pct, null);
});
test('preparación rechaza rol sin panel y plan sin capacidad', async () => {
  for (const [rol, plan] of /** @type {const} */ ([
    ['caja_almacen', 'negocio'],
    ['dueno', 'inicio'],
  ])) {
    const p = await iniciar(rol, plan);
    await assert.rejects(conPanel(p, ventasPanel));
  }
});
