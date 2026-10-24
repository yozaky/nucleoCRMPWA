import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';

test('la programación de saldos contiene solo marcas técnicas y se reactiva al cambiar la empresa', async () => {
  const p = await iniciar();
  const r = await cliente.query('SELECT * FROM nucleo_jobs.revision_saldo WHERE empresa_id=$1', [
    p.cuenta.id,
  ]);
  assert.deepEqual(Object.keys(r.rows[0]).sort(), [
    'empresa_id',
    'revisar_desde',
    'ultima_publicacion',
  ]);
  await cliente.query(
    "UPDATE nucleo_jobs.revision_saldo SET revisar_desde='2099-01-01' WHERE empresa_id=$1",
    [p.cuenta.id],
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET zona_horaria='America/Tijuana' WHERE id=$1", [p.cuenta.id]),
  );
  const m = await cliente.query(
    'SELECT revisar_desde FROM nucleo_jobs.revision_saldo WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  assert.ok(m.rows[0].revisar_desde.getTime() < Date.now() + 1000);
  const permisos =
    await cliente.query(`SELECT has_table_privilege(current_user,'nucleo_jobs.revision_saldo','INSERT') crear,
    has_table_privilege(current_user,'nucleo_jobs.revision_saldo','DELETE') borrar,
    has_function_privilege(current_user,'public.programar_revision_saldo()','EXECUTE') ejecutar`);
  assert.deepEqual(permisos.rows, [{ crear: false, borrar: false, ejecutar: false }]);
});

test('la evidencia fuerza RLS, evita duplicados y no admite cambios desde aplicación', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    id = crearId();
  const insertar = () =>
    cliente.query(
      `INSERT INTO nucleo_jobs.diferencia_saldo(empresa_id,entidad_tipo,entidad_id,huella,observado,esperado)
    VALUES($1,'cliente',$2,$3,'{"saldo_cache":"1.00"}','{"saldo_cache":"0.00"}') ON CONFLICT DO NOTHING`,
      [a.cuenta.id, id, 'a'.repeat(64)],
    );
  await enEmpresa(a.cuenta.id, insertar);
  await enEmpresa(a.cuenta.id, async () => {
    assert.equal((await insertar()).rowCount, 0);
    assert.equal((await cliente.query('SELECT id FROM nucleo_jobs.diferencia_saldo')).rowCount, 1);
    // Los fallos se aíslan con savepoint para conservar la transacción de la prueba.
    for (const sql of [
      'UPDATE nucleo_jobs.diferencia_saldo SET detectado_en=now()',
      'DELETE FROM nucleo_jobs.diferencia_saldo',
    ]) {
      await cliente.query('SAVEPOINT rechazo');
      await assert.rejects(cliente.query(sql), { code: '42501' });
      await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
    }
  });
  await enEmpresa(b.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM nucleo_jobs.diferencia_saldo')).rowCount, 0);
    await cliente.query('SAVEPOINT ajeno');
    await assert.rejects(insertar(), { code: '42501' });
    await cliente.query('ROLLBACK TO SAVEPOINT ajeno');
  });
  assert.equal((await cliente.query('SELECT id FROM nucleo_jobs.diferencia_saldo')).rowCount, 0);
  const seguridad = await cliente.query(
    "SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='nucleo_jobs.diferencia_saldo'::regclass",
  );
  assert.deepEqual(seguridad.rows, [{ relrowsecurity: true, relforcerowsecurity: true }]);
});

test('la cola de saldos tiene reintentos y no permite administrar su definición', async () => {
  const r = await cliente.query(
    "SELECT retry_limit,expire_seconds FROM nucleo_jobs.queue WHERE name='saldos_verificar'",
  );
  assert.deepEqual(r.rows, [{ retry_limit: 5, expire_seconds: 120 }]);
  assert.equal((await cliente.query('SELECT id FROM empresa')).rowCount, 0);
});
