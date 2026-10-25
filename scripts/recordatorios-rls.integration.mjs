import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { nota } from './pagos-fixture.mjs';
/** @param {string} sql @param {unknown[]} valores @param {string} code */
async function denegar(sql, valores, code) {
  await cliente.query('SAVEPOINT rechazo');
  await assert.rejects(cliente.query(sql, valores), { code });
  await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
}
test('los recordatorios y avisos respetan empresa, cliente de la nota y destinatario', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    ca = await padre(a),
    otro = await padre(a),
    cb = await padre(b),
    na = await nota(a, ca),
    nb = await nota(b, cb);
  const sql =
    "INSERT INTO recordatorio_cobro(empresa_id,nota_venta_id,cliente_id,destinatario_id,programado_para,tipo) VALUES($1,$2,$3,$4,'2026-10-25','vencida') RETURNING id";
  await enEmpresa(a.cuenta.id, async () => {
    await denegar(sql, [a.cuenta.id, na.id, otro, a.cuenta.membresia_id], '23503');
    await denegar(sql, [a.cuenta.id, nb.id, cb, a.cuenta.membresia_id], '23503');
    await denegar(sql, [a.cuenta.id, na.id, ca, b.cuenta.membresia_id], '23503');
    const r = await cliente.query(sql, [a.cuenta.id, na.id, ca, a.cuenta.membresia_id]);
    await cliente.query(
      "INSERT INTO notificacion(empresa_id,usuario_id,tipo,titulo,cuerpo,ref_tipo,ref_id) VALUES($1,$2,'cobro','Cobros por revisar','Consulta la cobranza del negocio.','recordatorio_cobro',$3)",
      [a.cuenta.id, a.cuenta.usuario_id, r.rows[0].id],
    );
    await denegar(
      "INSERT INTO notificacion(empresa_id,usuario_id,tipo,titulo,cuerpo) VALUES($1,$2,'cobro','Prueba','Aviso genérico')",
      [a.cuenta.id, b.cuenta.usuario_id],
      '23503',
    );
  });
  await enEmpresa(b.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM recordatorio_cobro')).rowCount, 0);
    assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 0);
    assert.equal(
      (await cliente.query('SELECT id FROM config_cobranza WHERE empresa_id=$1', [a.cuenta.id]))
        .rowCount,
      0,
    );
  });
});
test('SQL rechaza calendarios inválidos y cambios de identidad de configuración', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, async () => {
    for (const dias of [[0, 0], [366], [null], Array.from({ length: 33 }, (_, i) => i)])
      await denegar(
        'UPDATE config_cobranza SET dias_recordatorio=$2::integer[] WHERE empresa_id=$1',
        [p.cuenta.id, dias],
        '23514',
      );
    await denegar(
      "UPDATE config_cobranza SET hora_aviso='24:00:00' WHERE empresa_id=$1",
      [p.cuenta.id],
      '23514',
    );
    await denegar(
      'UPDATE config_cobranza SET id=uuidv7() WHERE empresa_id=$1',
      [p.cuenta.id],
      '23514',
    );
  });
});
test('un recordatorio es único por nota y día y conserva referencias y atención', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c);
  await enEmpresa(p.cuenta.id, async () => {
    const sql =
      "INSERT INTO recordatorio_cobro(empresa_id,nota_venta_id,cliente_id,programado_para,tipo) VALUES($1,$2,$3,'2026-10-25','vencida') ON CONFLICT DO NOTHING RETURNING id";
    const r = await cliente.query(sql, [p.cuenta.id, n.id, c]);
    assert.equal((await cliente.query(sql, [p.cuenta.id, n.id, c])).rowCount, 0);
    await denegar(
      "UPDATE recordatorio_cobro SET mensaje_sugerido='Otro mensaje' WHERE id=$1",
      [r.rows[0].id],
      '23514',
    );
    await cliente.query(
      "UPDATE recordatorio_cobro SET estado='enviado',atendido_en=now() WHERE id=$1",
      [r.rows[0].id],
    );
    await denegar(
      "UPDATE recordatorio_cobro SET estado='pendiente',atendido_en=NULL WHERE id=$1",
      [r.rows[0].id],
      '23514',
    );
  });
});
