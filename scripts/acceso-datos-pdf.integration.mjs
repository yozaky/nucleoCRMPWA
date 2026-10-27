import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { crearArco, rutaArco } from './arco-fixture.mjs';
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function preparar(p) {
  const f = await crearArco(p);
  assert.equal(
    (
      await pedir('PATCH', rutaArco + '/' + f.entrada.id, p.token, {
        version: 1,
        accion: 'verificar_identidad',
        confirmada: true,
        motivo: 'Comprobación presencial declarada',
      })
    ).status,
    200,
  );
  return f;
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c @param {string} solicitud */
const descargar = (p, c, solicitud) =>
  pedir('POST', `clientes/${c}/exportar-datos/pdf`, p.token, { solicitud_id: solicitud });
test('PDF privado completo, filas extensas y auditoría por formato; ejemplo para revisión visual', async () => {
  const p = await iniciar('dueno', 'gratis'),
    f = await preparar(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO nota_venta(empresa_id,cliente_id,folio,estado,fecha_emision,fecha_vencimiento,subtotal,total,saldo,clave_emision,version_emision,emitida_en) SELECT $1,$2,'NV-'||lpad(n::text,6,'0'),'emitida','2026-10-24','2026-10-24',1.01,1.01,1.01,'datos-'||n,1,now() FROM generate_series(1,51)n",
      [p.cuenta.id, f.cliente_id],
    );
    await cliente.query(
      "UPDATE cliente SET saldo_cache=51.51,correo='titular@ejemplo.invalid' WHERE id=$1",
      [f.cliente_id],
    );
  });
  const r = await descargar(p, f.cliente_id, f.entrada.id);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="datos-cliente.pdf"');
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.subarray(0, 5).toString(), '%PDF-');
  assert.match(b.toString('latin1'), /%%EOF\s*$/);
  await mkdir(new URL('../tmp/pdfs/', import.meta.url), { recursive: true });
  await writeFile(new URL('../tmp/pdfs/datos-cliente.pdf', import.meta.url), b);
  await enEmpresa(p.cuenta.id, async () => {
    const a = await cliente.query(
      "SELECT cambios FROM bitacora_auditoria WHERE entidad_tipo='datos_cliente_pdf'",
    );
    assert.equal(a.rowCount, 1);
    assert.equal(a.rows[0].cambios, null);
    assert.equal(
      (await cliente.query('SELECT saldo_cache::text FROM cliente WHERE id=$1', [f.cliente_id]))
        .rows[0].saldo_cache,
      '51.51',
    );
  });
});
test('la descarga aplica identidad, empresa y estado de la misma forma que JSON', async () => {
  const p = await iniciar(),
    f = await crearArco(p);
  await error(await descargar(p, f.cliente_id, f.entrada.id), 409, 'ESTADO_INVALIDO');
  const b = await iniciar();
  await error(await descargar(b, f.cliente_id, f.entrada.id), 404, 'NO_ENCONTRADO');
});
test('un fallo de auditoría impide entregar el PDF', async () => {
  const p = await iniciar(),
    f = await preparar(p),
    req = createRequire(import.meta.url);
  assert.equal((await descargar(p, f.cliente_id, f.entrada.id)).status, 200);
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
  const b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw Error('Fallo sintético');
  };
  try {
    const r = await descargar(p, f.cliente_id, f.entrada.id);
    assert.equal(r.status, 500);
    assert.ok(r.headers.get('content-type')?.includes('problem+json'));
  } finally {
    b.registrar = original;
  }
});
