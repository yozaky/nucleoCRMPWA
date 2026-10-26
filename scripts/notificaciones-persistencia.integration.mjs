import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function sembrar(p) {
  const d = crearId(),
    s = crearId(),
    n = crearId();
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("INSERT INTO dispositivo(id,usuario_id,plataforma) VALUES($1,$2,'web')", [
      d,
      p.cuenta.usuario_id,
    ]);
    await cliente.query(
      "INSERT INTO push_suscripcion(id,dispositivo_id,tipo,endpoint_o_token) VALUES($1,$2,'webpush',$3)",
      [s, d, 'https://fcm.googleapis.com/sintetico-' + s],
    );
    await cliente.query(
      "INSERT INTO notificacion(empresa_id,id,usuario_id,tipo,titulo,cuerpo) VALUES($1,$2,$3,'sistema','Aviso','Aviso genérico')",
      [p.cuenta.id, n, p.cuenta.usuario_id],
    );
  });
  return { d, s, n };
}
test('entregas tienen RLS forzada, destinatario compuesto y unicidad por suscripción', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    x = await sembrar(a),
    y = await sembrar(b);
  await enEmpresa(a.cuenta.id, async () => {
    const r = await cliente.query(
      "SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public.notificacion_entrega'::regclass",
    );
    assert.equal(r.rows[0].relrowsecurity, true);
    assert.equal(r.rows[0].relforcerowsecurity, true);
    const insertar =
      'INSERT INTO notificacion_entrega(empresa_id,notificacion_id,push_suscripcion_id) VALUES($1,$2,$3)';
    await cliente.query(insertar, [a.cuenta.id, x.n, x.s]);
    const rechazos = /** @type {Array<[unknown[],string]>} */ ([
      [[a.cuenta.id, x.n, x.s], '23505'],
      [[a.cuenta.id, x.n, y.s], '23514'],
      [[b.cuenta.id, y.n, y.s], '23514'],
    ]);
    for (const [valores, codigo] of rechazos) {
      await cliente.query('SAVEPOINT rechazo');
      await assert.rejects(cliente.query(insertar, valores), { code: codigo });
      await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
    }
    assert.equal((await cliente.query('SELECT * FROM notificacion_entrega')).rowCount, 1);
  });
  await enEmpresa(b.cuenta.id, async () =>
    assert.equal((await cliente.query('SELECT * FROM notificacion_entrega')).rowCount, 0),
  );
});
test('alta de avisos programa la empresa y las marcas de entrega son coherentes', async () => {
  const p = await iniciar(),
    x = await sembrar(p);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal(
      (
        await cliente.query('SELECT empresa_id FROM nucleo_jobs.agenda_push WHERE empresa_id=$1', [
          p.cuenta.id,
        ])
      ).rowCount,
      1,
    );
    const insertar =
      'INSERT INTO notificacion_entrega(empresa_id,notificacion_id,push_suscripcion_id,estado,intentos) VALUES($1,$2,$3,$4,$5)';
    for (const [estado, intentos] of [
      ['enviada', 1],
      ['pendiente', 6],
    ]) {
      await cliente.query('SAVEPOINT rechazo');
      await assert.rejects(cliente.query(insertar, [p.cuenta.id, x.n, x.s, estado, intentos]), {
        code: '23514',
      });
      await cliente.query('ROLLBACK TO SAVEPOINT rechazo');
    }
    assert.ok(
      (await cliente.query("SELECT name FROM nucleo_jobs.queue WHERE name='notificaciones_push'"))
        .rowCount,
    );
  });
});
