import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
import { preparar, generar, generador, reloj } from './recordatorios-fixture.mjs';
test('el reloj simulado crea los cinco avisos y una notificación genérica por nota', async () => {
  const { p } = await preparar([
    '2026-10-28',
    '2026-10-25',
    '2026-10-22',
    '2026-10-18',
    '2026-10-10',
  ]);
  assert.deepEqual(await generar(p), { revisadas: 5, creadas: 5, cursor: null });
  await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query(
      'SELECT tipo,estado,destinatario_id,mensaje_sugerido FROM recordatorio_cobro ORDER BY creado_en,id',
    );
    assert.deepEqual(
      r.rows.map((r) => r.tipo),
      ['antes', 'vence_hoy', 'vencida', 'vencida', 'vencida'],
    );
    assert.ok(
      r.rows.every(
        (r) =>
          r.estado === 'notificado' &&
          r.destinatario_id === p.cuenta.membresia_id &&
          r.mensaje_sugerido.includes('$100.01'),
      ),
    );
    const avisos = await cliente.query('SELECT usuario_id,titulo,cuerpo FROM notificacion');
    assert.equal(avisos.rowCount, 5);
    assert.ok(
      avisos.rows.every(
        (r) =>
          r.usuario_id === p.cuenta.usuario_id &&
          !r.cuerpo.includes('100.01') &&
          !r.cuerpo.includes('Cliente'),
      ),
    );
    const a = await cliente.query(
      "SELECT usuario_id,creado_por FROM bitacora_auditoria WHERE entidad_tipo='recordatorio_cobro'",
    );
    assert.equal(a.rowCount, 5);
    assert.ok(a.rows.every((r) => r.usuario_id === null && r.creado_por === null));
  });
});
test('calendario vacío, trabajo atrasado o sobre inválido no genera avisos', async () => {
  const { p } = await preparar();
  assert.equal(
    (await generador().procesar({ empresa_id: p.cuenta.id, fecha: '2026-10-24' }, reloj)).creadas,
    0,
  );
  assert.equal(
    (
      await generador().procesar(
        { empresa_id: p.cuenta.id, fecha: '2026-10-25', extra: true },
        reloj,
      )
    ).creadas,
    0,
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'UPDATE config_cobranza SET dias_recordatorio=ARRAY[]::int[] WHERE empresa_id=$1',
      [p.cuenta.id],
    ),
  );
  assert.equal((await generar(p)).creadas, 0);
});
