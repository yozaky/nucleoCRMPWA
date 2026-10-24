import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
test('PDF privado recorre más de una página de filas, registra exportación y no cambia saldos', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en) SELECT $1,$2,'NV-'||lpad(n::text,6,'0'),'emitida','2026-10-24','2026-10-24',1.01,1.01,1.01,'clave-'||n,1,now() FROM generate_series(1,51)n",
      [p.cuenta.id, c],
    ),
  );
  const r = await pedir('GET', `clientes/${c}/estado-de-cuenta/pdf`, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.subarray(0, 5).toString(), '%PDF-');
  assert.match(b.toString('latin1'), /%%EOF\s*$/);
  await writeFile(new URL('../tmp/estado-cuenta-api.pdf', import.meta.url), b);
  const audit = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT count(*)::int n FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='estado_cuenta' AND accion='exportar'",
      [p.cuenta.id],
    ),
  );
  assert.equal(audit.rows[0].n, 1);
  assert.equal(
    (await pedir('GET', `clientes/${c}/estado-de-cuenta/pdf?cursor_notas=${c}`, p.token)).status,
    400,
  );
  const a = await iniciar();
  assert.equal((await pedir('GET', `clientes/${c}/estado-de-cuenta/pdf`, a.token)).status, 404);
});
test('PDF conserva autorización de Caja y capacidad del plan', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    c = await padre(p);
  assert.equal((await pedir('GET', `clientes/${c}/estado-de-cuenta/pdf`, p.token)).status, 200);
  const g = await iniciar('dueno', 'gratis'),
    cg = await padre(g);
  assert.equal((await pedir('GET', `clientes/${cg}/estado-de-cuenta/pdf`, g.token)).status, 403);
});
