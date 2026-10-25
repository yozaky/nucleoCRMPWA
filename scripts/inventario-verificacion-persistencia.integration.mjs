import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
test('evidencias forzadas por RLS son inmutables, deduplicadas y con relaciones compuestas', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    b = await iniciar('dueno', 'negocio'),
    t = await productosStock(b);
  const insertar = () =>
    cliente.query(
      `INSERT INTO nucleo_jobs.diferencia_inventario(empresa_id,almacen_id,producto_id,huella,observado,esperado) VALUES($1,$2,$3,$4,'{"cantidad":"1.000"}','{"cantidad":"0.000"}') ON CONFLICT DO NOTHING`,
      [p.cuenta.id, s.almacen_id, s.ids[0], 'a'.repeat(64)],
    );
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await insertar()).rowCount, 1);
    assert.equal((await insertar()).rowCount, 0);
    assert.equal(
      (await cliente.query('SELECT id FROM nucleo_jobs.diferencia_inventario')).rowCount,
      1,
    );
    for (const sql of [
      'UPDATE nucleo_jobs.diferencia_inventario SET detectado_en=now()',
      'DELETE FROM nucleo_jobs.diferencia_inventario',
    ]) {
      await cliente.query('SAVEPOINT rechazo');
      await assert.rejects(cliente.query(sql), { code: '42501' });
      await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
    }
    await cliente.query('SAVEPOINT relacion');
    await assert.rejects(
      cliente.query(
        `INSERT INTO nucleo_jobs.diferencia_inventario(empresa_id,almacen_id,producto_id,huella,observado,esperado) VALUES($1,$2,$3,$4,'{"cantidad":"2.000"}','{"cantidad":"0.000"}')`,
        [p.cuenta.id, t.almacen_id, s.ids[0], 'b'.repeat(64)],
      ),
      { code: '23503' },
    );
    await cliente.query('ROLLBACK TO SAVEPOINT relacion');
  });
  await enEmpresa(b.cuenta.id, async () => {
    assert.equal(
      (await cliente.query('SELECT id FROM nucleo_jobs.diferencia_inventario')).rowCount,
      0,
    );
    await cliente.query('SAVEPOINT ajeno');
    await assert.rejects(insertar(), { code: '42501' });
    await cliente.query('ROLLBACK TO SAVEPOINT ajeno');
  });
  assert.equal(
    (await cliente.query('SELECT id FROM nucleo_jobs.diferencia_inventario')).rowCount,
    0,
  );
  const seguridad = await cliente.query(
    "SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='nucleo_jobs.diferencia_inventario'::regclass",
  );
  assert.deepEqual(seguridad.rows, [{ relrowsecurity: true, relforcerowsecurity: true }]);
});
test('agenda técnica sin datos personales y cola con reintentos, sin administrar definiciones', async () => {
  const p = await iniciar('dueno', 'negocio'),
    r = await cliente.query('SELECT * FROM nucleo_jobs.revision_inventario WHERE empresa_id=$1', [
      p.cuenta.id,
    ]);
  assert.equal(r.rowCount, 1);
  assert.deepEqual(Object.keys(r.rows[0]).sort(), [
    'empresa_id',
    'revisar_desde',
    'ultima_publicacion',
  ]);
  const cola = await cliente.query(
    "SELECT retry_limit,expire_seconds FROM nucleo_jobs.queue WHERE name='inventario_verificar'",
  );
  assert.deepEqual(cola.rows, [{ retry_limit: 5, expire_seconds: 120 }]);
  assert.equal((await cliente.query('SELECT id FROM empresa')).rowCount, 0);
  const permiso = await cliente.query(
    "SELECT has_function_privilege(current_user,'nucleo_jobs.create_queue(text,jsonb)','EXECUTE') permitido",
  );
  assert.equal(permiso.rows[0].permitido, false);
});
