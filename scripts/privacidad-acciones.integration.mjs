import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { cliente, app } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa, padre } from './crm-fixture.mjs';
import { nota } from './pagos-fixture.mjs';
import { configuracionAvisoPrueba as configuracion } from './aviso-negocio-fixture.mjs';
const ruta = (/** @type {string} */ id) => `clientes/${id}/privacidad`;
test('bloqueo versionado preserva dinero, aislamiento y evidencia', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '100.01');
  const f = await (await pedir('GET', ruta(c), p.token)).json();
  const r = await pedir('POST', ruta(c) + '/bloquear', p.token, { version: f.cliente.version });
  assert.equal(r.status, 200, await r.clone().text());
  const d = await r.json();
  assert.ok(d.cliente.bloqueado_en);
  assert.equal(d.cliente.acepta_contacto, false);
  await enEmpresa(p.cuenta.id, async () => {
    const fila = (
      await cliente.query('SELECT total::text,saldo::text,estado FROM nota_venta WHERE id=$1', [
        n.id,
      ])
    ).rows[0];
    assert.deepEqual(fila, { total: '100.01', saldo: '100.01', estado: 'emitida' });
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='cliente_bloqueo' AND entidad_id=$1",
          [c],
        )
      ).rowCount,
      1,
    );
  });
  await error(
    await pedir('POST', ruta(c) + '/bloquear', p.token, { version: f.cliente.version }),
    409,
    'VERSION_CONFLICT',
  );
  const otro = await iniciar();
  await error(
    await pedir('POST', ruta(c) + '/bloquear', otro.token, { version: d.cliente.version }),
    404,
    'NO_ENCONTRADO',
  );
});
test('revocación por finalidad conserva negativos y otras finalidades', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const borrador = await (
    await pedir('PUT', 'empresa/privacidad/aviso', p.token, { configuracion })
  ).json();
  assert.equal(
    (
      await pedir('POST', 'empresa/privacidad/aviso/publicar', p.token, {
        version: borrador.version,
      })
    ).status,
    200,
  );
  await enEmpresa(p.cuenta.id, async () => {
    const aviso = (
      await cliente.query('SELECT id FROM aviso_privacidad_version WHERE empresa_id=$1 LIMIT 1', [
        p.cuenta.id,
      ])
    ).rows[0].id;
    await cliente.query(
      "INSERT INTO consentimiento(empresa_id,cliente_id,aviso_version_id,finalidad,otorgado,medio) VALUES($1,$2,$3,'comunicaciones',true,'verbal'),($1,$2,$3,'comunicaciones',false,'verbal'),($1,$2,$3,'marketing',true,'verbal')",
      [p.cuenta.id, c, aviso],
    );
  });
  const f = await (await pedir('GET', ruta(c), p.token)).json();
  const r = await pedir('POST', ruta(c) + '/revocar-finalidad', p.token, {
    version: f.cliente.version,
    finalidad: 'comunicaciones',
  });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.cliente.acepta_contacto, false);
  await enEmpresa(p.cuenta.id, async () => {
    const filas = (
      await cliente.query(
        'SELECT finalidad,otorgado,revocado_en FROM consentimiento WHERE cliente_id=$1',
        [c],
      )
    ).rows;
    assert.equal(filas.length, 3);
    assert.ok(filas.find((f) => f.finalidad === 'comunicaciones' && f.otorgado).revocado_en);
    assert.equal(filas.find((f) => !f.otorgado).revocado_en, null);
    assert.equal(filas.find((f) => f.finalidad === 'marketing').revocado_en, null);
  });
});
test('rol, suscripción y fallo de auditoría no dejan bloqueo parcial', async () => {
  const vendedor = await iniciar('vendedor'),
    c = await padre(vendedor);
  await error(
    await pedir('POST', ruta(c) + '/bloquear', vendedor.token, { version: 1 }),
    403,
    'SIN_PERMISO',
  );
  const p = await iniciar(),
    id = await padre(p);
  const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
  const { BitacoraService } = requireApi('./dist/common/bitacora.service.js');
  const servicio = app.get(BitacoraService),
    original = servicio.registrar;
  servicio.registrar = async () => {
    throw Error('Fallo sintético');
  };
  try {
    assert.equal(
      (await pedir('POST', ruta(id) + '/bloquear', p.token, { version: 1 })).status,
      500,
    );
  } finally {
    servicio.registrar = original;
  }
  const f = await (await pedir('GET', ruta(id), p.token)).json();
  assert.equal(f.cliente.bloqueado_en, null);
  assert.equal(f.cliente.version, 1);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(
    await pedir('POST', ruta(id) + '/bloquear', p.token, { version: 1 }),
    403,
    'SIN_PERMISO',
  );
});
