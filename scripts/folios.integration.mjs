import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cuentaVerificada, empresaDelCorreo, cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js'),
);
/** @type {typeof import('../apps/api/src/folios/folios.service.js')} */
const { FoliosService } = req(
  path.join(RAIZ_REPOSITORIO, 'apps/api/dist/folios/folios.service.js'),
);
async function preparar() {
  const d = await cuentaVerificada();
  const e = await empresaDelCorreo(d.correo);
  assert.ok(e);
  return {
    cuenta: e,
    identidad: {
      usuario_id: e.usuario_id,
      empresa_id: e.id,
      membresia_id: e.membresia_id,
      rol: 'dueno',
    },
  };
}
test('veinte transacciones simultáneas producen folios consecutivos, únicos y aislados', async () => {
  const a = await preparar(),
    b = await preparar();
  const tenant = app.get(TenantContext),
    folios = app.get(FoliosService);
  const resultados = await Promise.all(
    Array.from({ length: 20 }, () =>
      tenant.ejecutar(a.identidad, () => folios.siguiente('cotizacion')),
    ),
  );
  assert.deepEqual(
    resultados.sort(),
    Array.from({ length: 20 }, (_, i) => `COT-${String(i + 1).padStart(6, '0')}`),
  );
  assert.equal(
    await tenant.ejecutar(b.identidad, () => folios.siguiente('cotizacion')),
    'COT-000001',
  );
  assert.equal(await tenant.ejecutar(a.identidad, () => folios.siguiente('pedido')), 'PED-000001');
  const numero = await enEmpresa(a.cuenta.id, () =>
    cliente.query(
      "SELECT ultimo_numero::text FROM serie_folio WHERE empresa_id=$1 AND tipo_documento='cotizacion'",
      [a.cuenta.id],
    ),
  );
  assert.equal(numero.rows[0].ultimo_numero, '20');
});
test('un error posterior revierte el contador y permite reutilizar el número sin salto', async () => {
  const p = await preparar();
  const tenant = app.get(TenantContext),
    folios = app.get(FoliosService);
  await assert.rejects(
    tenant.ejecutar(p.identidad, async () => {
      assert.equal(await folios.siguiente('cotizacion'), 'COT-000001');
      throw new Error('Falla sintética posterior al folio.');
    }),
  );
  assert.equal(
    await tenant.ejecutar(p.identidad, () => folios.siguiente('cotizacion')),
    'COT-000001',
  );
  await assert.rejects(folios.siguiente('cotizacion'));
});
test('serie ausente, retirada o agotada no se recrea ni se reinicia', async () => {
  const p = await preparar();
  const tenant = app.get(TenantContext),
    folios = app.get(FoliosService);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE serie_folio SET ultimo_numero=9223372036854775807 WHERE empresa_id=$1 AND tipo_documento='cotizacion'",
      [p.cuenta.id],
    ),
  );
  await assert.rejects(tenant.ejecutar(p.identidad, () => folios.siguiente('cotizacion')));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE serie_folio SET eliminado_en=now() WHERE empresa_id=$1 AND tipo_documento='pedido'",
      [p.cuenta.id],
    ),
  );
  await assert.rejects(tenant.ejecutar(p.identidad, () => folios.siguiente('pedido')));
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT ultimo_numero::text FROM serie_folio WHERE empresa_id=$1 AND tipo_documento='cotizacion'",
      [p.cuenta.id],
    ),
  );
  assert.equal(r.rows[0].ultimo_numero, '9223372036854775807');
});
