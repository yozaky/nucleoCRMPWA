import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordatorioCobroRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { preparar, generar } from './recordatorios-fixture.mjs';
import { iniciar, pedir, enEmpresa, error } from './crm-fixture.mjs';
import { pagar, entrada } from './pagos-fixture.mjs';
async function pendiente() {
  const f = await preparar();
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET telefono='+525555555555' WHERE empresa_id=$1 AND id=$2", [
      f.p.cuenta.id,
      f.c,
    ]),
  );
  await generar(f.p);
  const r = await enEmpresa(f.p.cuenta.id, () =>
    cliente.query('SELECT id FROM recordatorio_cobro WHERE empresa_id=$1', [f.p.cuenta.id]),
  );
  assert.ok(r.rows[0]);
  return { ...f, id: String(r.rows[0].id) };
}
/** @param {Awaited<ReturnType<typeof pendiente>>} f @param {number} [version] */
const whatsapp = (f, version = 1) =>
  pedir('POST', `recordatorios-cobro/${f.id}/whatsapp`, f.p.token, { version });
test('prepara el enlace sin cambiar versión, atención, saldo o auditoría', async () => {
  const f = await pendiente();
  const anterior = await enEmpresa(f.p.cuenta.id, () =>
    cliente.query(
      'SELECT (SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1) auditorias,(SELECT saldo_cache::text FROM cliente WHERE empresa_id=$1 AND id=$2) saldo',
      [f.p.cuenta.id, f.c],
    ),
  );
  const r = await whatsapp(f);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const d = recordatorioCobroRespuestaSchema.parse(await r.json());
  assert.equal(d.id, f.id);
  assert.equal(d.version, 1);
  assert.equal(d.estado, 'notificado');
  assert.equal(d.atendido_en, null);
  assert.ok(d.enlace_whatsapp?.startsWith('https://wa.me/525555555555'));
  assert.ok(d.mensaje_sugerido.includes('$100.01'));
  const despues = await enEmpresa(f.p.cuenta.id, () =>
    cliente.query(
      'SELECT (SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1) auditorias,(SELECT saldo_cache::text FROM cliente WHERE empresa_id=$1 AND id=$2) saldo',
      [f.p.cuenta.id, f.c],
    ),
  );
  assert.deepEqual(despues.rows, anterior.rows);
});
test('prepara con el saldo vigente y deja intacto el mensaje histórico', async () => {
  const f = await pendiente();
  assert.ok(f.notas[0]);
  assert.equal(
    (
      await pagar(
        f.p,
        entrada(f.c, { aplicaciones: [{ nota_venta_id: f.notas[0].id, monto_aplicado: '40.01' }] }),
      )
    ).status,
    201,
  );
  const r = await whatsapp(f);
  assert.equal(r.status, 200);
  const d = recordatorioCobroRespuestaSchema.parse(await r.json());
  assert.equal(d.saldo, '60.00');
  assert.ok(d.mensaje_sugerido.includes('$60.00'));
  await enEmpresa(f.p.cuenta.id, async () => {
    const r = await cliente.query(
      'SELECT mensaje_sugerido,version FROM recordatorio_cobro WHERE empresa_id=$1 AND id=$2',
      [f.p.cuenta.id, f.id],
    );
    assert.ok(r.rows[0].mensaje_sugerido.includes('$100.01'));
    assert.equal(r.rows[0].version, 1);
  });
});
test('una oposición, bloqueo o pago completo posterior impide liberar el enlace', async () => {
  for (const cambio of ['acepta_contacto=false', 'bloqueado_en=now()', 'anonimizado_en=now()']) {
    const f = await pendiente();
    await enEmpresa(f.p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${cambio} WHERE empresa_id=$1 AND id=$2`, [
        f.p.cuenta.id,
        f.c,
      ]),
    );
    await error(await whatsapp(f), 404, 'NO_ENCONTRADO');
  }
  const f = await pendiente();
  assert.ok(f.notas[0]);
  assert.equal(
    (
      await pagar(
        f.p,
        entrada(f.c, {
          monto: '100.01',
          aplicaciones: [{ nota_venta_id: f.notas[0].id, monto_aplicado: '100.01' }],
        }),
      )
    ).status,
    201,
  );
  await error(await whatsapp(f), 404, 'NO_ENCONTRADO');
});
test('revalida teléfono, plantilla y estado pendiente sin aceptar una versión anterior', async () => {
  const f = await pendiente();
  await error(await whatsapp(f, 2), 409, 'VERSION_CONFLICT');
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query(
      "UPDATE plantilla_mensaje SET activa=false WHERE empresa_id=$1 AND clave='cobro'",
      [f.p.cuenta.id],
    ),
  );
  await error(await whatsapp(f), 409, 'ESTADO_INVALIDO');
  await enEmpresa(f.p.cuenta.id, async () => {
    await cliente.query(
      "UPDATE plantilla_mensaje SET activa=true WHERE empresa_id=$1 AND clave='cobro'",
      [f.p.cuenta.id],
    );
    await cliente.query('UPDATE cliente SET telefono=NULL WHERE empresa_id=$1 AND id=$2', [
      f.p.cuenta.id,
      f.c,
    ]);
  });
  await error(await whatsapp(f), 409, 'ESTADO_INVALIDO');
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET telefono='+525555555555' WHERE empresa_id=$1 AND id=$2", [
      f.p.cuenta.id,
      f.c,
    ]),
  );
  assert.equal(
    (await pedir('POST', `recordatorios-cobro/${f.id}/marcar-enviado`, f.p.token, { version: 1 }))
      .status,
    200,
  );
  await error(await whatsapp(f, 2), 409, 'ESTADO_INVALIDO');
});
test('empresa, permisos, suscripción y sobre estricto se comprueban en cada preparación', async () => {
  const f = await pendiente(),
    b = await iniciar();
  await error(
    await pedir('POST', `recordatorios-cobro/${f.id}/whatsapp`, b.token, { version: 1 }),
    404,
    'NO_ENCONTRADO',
  );
  for (const rol of /** @type {const} */ (['contador', 'vendedor'])) {
    const p = await iniciar(rol, 'negocio');
    await error(
      await pedir('POST', `recordatorios-cobro/${f.id}/whatsapp`, p.token, { version: 1 }),
      403,
      'SIN_PERMISO',
    );
  }
  await error(
    await pedir('POST', `recordatorios-cobro/${f.id}/whatsapp`, f.p.token, {
      version: 1,
      empresa_id: b.cuenta.id,
    }),
    400,
    'VALIDACION',
  );
  await enEmpresa(f.p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [f.p.cuenta.id]),
  );
  await error(await whatsapp(f), 403, 'SIN_PERMISO');
});
