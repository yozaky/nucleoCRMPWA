import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
test('registrar empresa crea una configuración única con los cinco desplazamientos', async () => {
  const p = await iniciar();
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT empresa_id,dias_recordatorio,notificar_push,hora_aviso::text,version,creado_por FROM config_cobranza WHERE empresa_id=$1',
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(r.rows, [
    {
      empresa_id: p.cuenta.id,
      dias_recordatorio: [-3, 0, 3, 7, 15],
      notificar_push: false,
      hora_aviso: '09:00:00',
      version: 1,
      creado_por: null,
    },
  ]);
  await enEmpresa(p.cuenta.id, async () => {
    const actual = await cliente.query(
      'UPDATE config_cobranza SET dias_recordatorio=ARRAY[]::integer[],actualizado_por=$2 WHERE empresa_id=$1 RETURNING version',
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    assert.equal(actual.rows[0].version, 2);
  });
});
test('configuración, recordatorios y avisos internos fuerzan RLS y deniegan borrado a la API', async () => {
  for (const tabla of ['config_cobranza', 'recordatorio_cobro', 'notificacion']) {
    const r = await cliente.query(
      "SELECT relrowsecurity,relforcerowsecurity,has_table_privilege(current_user,oid,'DELETE') borrar FROM pg_class WHERE oid=$1::regclass",
      [tabla],
    );
    assert.deepEqual(r.rows, [{ relrowsecurity: true, relforcerowsecurity: true, borrar: false }]);
    assert.equal((await cliente.query(`SELECT id FROM ${tabla}`)).rowCount, 0);
  }
});
