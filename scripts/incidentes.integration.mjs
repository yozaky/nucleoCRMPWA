import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import {
  crearId,
  incidenteDetalleSchema,
  incidenteListaSchema,
} from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa } from './crm-fixture.mjs';
const ruta = 'privacidad/incidentes';
const entrada = () => ({
  id: crearId(),
  descripcion: 'Incidente sintético sin datos personales',
  severidad: 'media',
  detectado_en: '2026-10-25T12:00:00.000Z',
});
test('creación estable y lista mínima con aislamiento, filtro y cursor', async () => {
  const p = await iniciar(),
    otro = await iniciar(),
    e = entrada();
  for (let n = 0; n < 2; n++) {
    const r = await pedir('POST', ruta, p.token, e);
    assert.equal(r.status, 201);
    incidenteDetalleSchema.parse(await r.json());
  }
  await error(
    await pedir('POST', ruta, p.token, { ...e, descripcion: 'Otra captura sintética' }),
    409,
    'VERSION_CONFLICT',
  );
  const dos = entrada();
  assert.equal((await pedir('POST', ruta, p.token, dos)).status, 201);
  const lista = incidenteListaSchema.parse(
    await (await pedir('GET', ruta + '?limit=1&estado=abierto', p.token)).json(),
  );
  assert.equal(lista.datos.length, 1);
  assert.ok(lista.siguiente_cursor);
  const primera = lista.datos[0];
  assert.ok(primera);
  assert.ok(!('descripcion' in primera));
  const pagina = await (
    await pedir('GET', ruta + '?limit=1&cursor=' + lista.siguiente_cursor, p.token)
  ).json();
  assert.equal(pagina.datos.length, 1);
  assert.notEqual(pagina.datos[0].id, primera.id);
  await error(await pedir('GET', ruta + '/' + e.id, otro.token), 404, 'NO_ENCONTRADO');
  await enEmpresa(otro.cuenta.id, async () =>
    assert.equal(
      (await cliente.query('SELECT id FROM incidente_seguridad WHERE id=$1', [e.id])).rowCount,
      0,
    ),
  );
});
test('gestión con versión, fechas coherentes y notificación solo declarada', async () => {
  const p = await iniciar(),
    e = entrada();
  await pedir('POST', ruta, p.token, e);
  const cambio = {
    version: 1,
    estado: 'contenido',
    severidad: 'alta',
    acciones: 'Contención y evaluación sintéticas registradas',
    notificado_en: '2026-10-25T13:00:00.000Z',
  };
  assert.equal((await pedir('PATCH', ruta + '/' + e.id, p.token, cambio)).status, 400);
  assert.equal(
    (
      await pedir('PATCH', ruta + '/' + e.id, p.token, {
        ...cambio,
        notificado_en: '2020-01-01T00:00:00Z',
        notificacion_confirmada: true,
      })
    ).status,
    400,
  );
  const r = await pedir('PATCH', ruta + '/' + e.id, p.token, {
    ...cambio,
    notificacion_confirmada: true,
  });
  assert.equal(r.status, 200);
  const d = incidenteDetalleSchema.parse(await r.json());
  assert.equal(d.version, 2);
  await error(
    await pedir('PATCH', ruta + '/' + e.id, p.token, { ...cambio, notificado_en: null }),
    409,
    'VERSION_CONFLICT',
  );
  const cerrado = await pedir('PATCH', ruta + '/' + e.id, p.token, {
    ...cambio,
    version: 2,
    estado: 'cerrado',
    notificacion_confirmada: true,
  });
  assert.equal(cerrado.status, 200);
  await error(
    await pedir('PATCH', ruta + '/' + e.id, p.token, {
      ...cambio,
      version: 3,
      notificacion_confirmada: true,
    }),
    409,
    'ESTADO_INVALIDO',
  );
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 0);
    assert.equal(
      (
        await cliente.query("SELECT id FROM nucleo_jobs.job WHERE data->>'empresa_id'=$1", [
          p.cuenta.id,
        ])
      ).rowCount,
      0,
    );
  });
});
test('rol, suscripción y auditoría protegen el registro; no se guarda una alta fallida', async () => {
  const v = await iniciar('contador', 'negocio');
  await error(await pedir('GET', ruta, v.token), 403, 'SIN_PERMISO');
  const p = await iniciar(),
    e = entrada(),
    req = createRequire(import.meta.url),
    { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
  const b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw Error('Fallo sintético');
  };
  try {
    assert.equal((await pedir('POST', ruta, p.token, e)).status, 500);
  } finally {
    b.registrar = original;
  }
  await error(await pedir('GET', ruta + '/' + e.id, p.token), 404, 'NO_ENCONTRADO');
  assert.equal(
    (await pedir('POST', ruta, p.token, { ...e, detectado_en: '2090-01-01T00:00:00Z' })).status,
    400,
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  assert.equal((await pedir('GET', ruta, p.token)).status, 200);
  await error(await pedir('POST', ruta, p.token, e), 403, 'SIN_PERMISO');
});
