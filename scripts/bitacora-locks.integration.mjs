import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { cliente, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

test('insertar auditoría no espera el bloqueo global del actor después de bloquear su empresa', async () => {
  const datos = await cuentaVerificada();
  const cuenta = await empresaDelCorreo(datos.correo);
  assert.ok(cuenta);
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const escritura = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await escritura.connect();
    await cliente.query('BEGIN');
    await cliente.query('SELECT id FROM usuario WHERE id=$1 FOR UPDATE', [cuenta.usuario_id]);
    await escritura.query('BEGIN');
    await escritura.query("SET LOCAL lock_timeout='500ms'");
    await escritura.query("SELECT set_config('app.empresa_id',$1,true)", [cuenta.id]);
    await escritura.query("SELECT pg_advisory_xact_lock(hashtextextended('nucleo:cupos:'||$1,0))", [
      cuenta.id,
    ]);
    const resultado = await escritura.query(
      "INSERT INTO bitacora_auditoria(empresa_id,usuario_id,creado_por,accion) VALUES($1,$2,$3,'consultar') RETURNING id",
      [cuenta.id, cuenta.usuario_id, cuenta.membresia_id],
    );
    assert.equal(resultado.rowCount, 1);
    const fk = await escritura.query(
      "SELECT conname FROM pg_constraint WHERE conrelid='bitacora_auditoria'::regclass AND conname IN ('bitacora_auditoria_empresa_id_usuario_id_fkey','bitacora_auditoria_usuario_id_fkey')",
    );
    assert.deepEqual(fk.rows, [{ conname: 'bitacora_auditoria_empresa_id_usuario_id_fkey' }]);
  } finally {
    await escritura.query('ROLLBACK').catch(() => {});
    await escritura.end();
    await cliente.query('ROLLBACK');
  }
});
