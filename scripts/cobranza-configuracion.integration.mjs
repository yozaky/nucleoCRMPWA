import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configuracionCobranzaRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa } from './crm-fixture.mjs';
const ruta = 'cobranza/configuracion',
  entrada = {
    version: 1,
    dias_recordatorio: [15, 0, -3],
    hora_aviso: '10:30:00',
    notificar_push: true,
  };
test('dueño consulta y actualiza calendario con versión, orden y auditoría', async () => {
  const p = await iniciar(),
    q = await pedir('GET', ruta, p.token);
  assert.equal(q.status, 200);
  assert.equal(q.headers.get('cache-control'), 'private, no-store');
  const original = configuracionCobranzaRespuestaSchema.parse(await q.json());
  assert.equal(original.zona_horaria, 'America/Mexico_City');
  const r = await pedir('PUT', ruta, p.token, entrada);
  assert.equal(r.status, 200, await r.clone().text());
  const d = configuracionCobranzaRespuestaSchema.parse(await r.json());
  assert.equal(d.version, 2);
  assert.deepEqual(d.dias_recordatorio, [-3, 0, 15]);
  assert.equal(d.hora_aviso, '10:30:00');
  assert.equal(d.id, original.id);
  await error(await pedir('PUT', ruta, p.token, entrada), 409, 'VERSION_CONFLICT');
  await enEmpresa(p.cuenta.id, async () => {
    const a = await cliente.query(
      "SELECT usuario_id FROM bitacora_auditoria WHERE entidad_tipo='config_cobranza' AND accion='actualizar'",
    );
    assert.deepEqual(a.rows, [{ usuario_id: p.cuenta.usuario_id }]);
  });
});
test('otros roles y el plan Gratis no administran el calendario', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'vendedor', 'contador'])) {
    const p = await iniciar(rol, 'negocio');
    await error(await pedir('GET', ruta, p.token), 403, 'SIN_PERMISO');
    await error(await pedir('PUT', ruta, p.token, entrada), 403, 'SIN_PERMISO');
  }
  const p = await iniciar('dueno', 'gratis');
  await error(await pedir('GET', ruta, p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
});
test('la configuración no admite empresa ajena ni modifica otra empresa', async () => {
  const a = await iniciar(),
    b = await iniciar();
  await error(
    await pedir('PUT', ruta, a.token, { ...entrada, empresa_id: b.cuenta.id }),
    400,
    'VALIDACION',
  );
  assert.equal((await pedir('PUT', ruta, a.token, entrada)).status, 200);
  const d = configuracionCobranzaRespuestaSchema.parse(
    await (await pedir('GET', ruta, b.token)).json(),
  );
  assert.equal(d.version, 1);
  assert.equal(d.empresa_id, b.cuenta.id);
});
test('vencida permite consulta pero rechaza escritura; calendario inválido se rechaza', async () => {
  const p = await iniciar();
  await error(
    await pedir('PUT', ruta, p.token, { ...entrada, dias_recordatorio: [0, 0] }),
    400,
    'VALIDACION',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', ruta, p.token)).status, 200);
  await error(await pedir('PUT', ruta, p.token, entrada), 403, 'SIN_PERMISO');
});
