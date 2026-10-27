import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { crearArco, rutaArco } from './arco-fixture.mjs';
import { arcoDetalleSchema } from '../packages/shared/dist/index.js';
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} id @param {import('../packages/shared/dist/index.js').ArcoSeguimiento} e */
async function seguir(p, id, e) {
  const r = await pedir('PATCH', rutaArco + '/' + id, p.token, e);
  assert.equal(r.status, 200, await r.clone().text());
  return arcoDetalleSchema.parse(await r.json());
}
test('iniciar, verificar y resolver conserva evidencia y no ejecuta bloqueo ni oposición', async () => {
  const p = await iniciar(),
    c = await crearArco(p),
    id = c.entrada.id;
  let f = await seguir(p, id, { version: 1, accion: 'iniciar' });
  assert.equal(f.solicitud.estado, 'en_proceso');
  await error(
    await pedir('PATCH', rutaArco + '/' + id, p.token, {
      version: 2,
      accion: 'atender',
      resolucion: 'Respuesta entregada',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  f = await seguir(p, id, {
    version: 2,
    accion: 'verificar_identidad',
    confirmada: true,
    motivo: 'Revisión presencial declarada',
  });
  assert.ok(f.solicitud.identidad_verificada_en);
  f = await seguir(p, id, {
    version: 3,
    accion: 'atender',
    resolucion: 'Respuesta entregada por el medio acordado',
  });
  assert.equal(f.solicitud.estado, 'atendida');
  assert.ok(f.solicitud.resuelta_en);
  assert.equal(f.historial.length, 4);
  await error(
    await pedir('PATCH', rutaArco + '/' + id, p.token, { version: 4, accion: 'iniciar' }),
    409,
    'ESTADO_INVALIDO',
  );
  await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query('SELECT acepta_contacto,bloqueado_en FROM cliente WHERE id=$1', [
      c.cliente_id,
    ]);
    assert.equal(r.rows[0].acepta_contacto, true);
    assert.equal(r.rows[0].bloqueado_en, null);
  });
});
test('fecha revisada, ampliación única motivada y rechazo conservan historial', async () => {
  const p = await iniciar(),
    c = await crearArco(p),
    id = c.entrada.id;
  const recepcion = c.detalle.solicitud.recibida_en.slice(0, 10);
  const fecha = new Date(recepcion + 'T00:00:00Z');
  fecha.setUTCDate(fecha.getUTCDate() + 25);
  let f = await seguir(p, id, {
    version: 1,
    accion: 'revisar_plazo',
    fecha_limite: fecha.toISOString().slice(0, 10),
    motivo: 'Se revisaron los días no laborables aplicables',
  });
  assert.equal(f.solicitud.fecha_limite, fecha.toISOString().slice(0, 10));
  f = await seguir(p, id, {
    version: 2,
    accion: 'ampliar',
    motivo: 'Búsqueda documental adicional justificada',
  });
  assert.ok(f.solicitud.ampliada_en);
  assert.equal(f.historial.length, 3);
  await error(
    await pedir('PATCH', rutaArco + '/' + id, p.token, {
      version: 3,
      accion: 'ampliar',
      motivo: 'Segundo intento',
    }),
    409,
    'ESTADO_INVALIDO',
  );
  await error(
    await pedir('PATCH', rutaArco + '/' + id, p.token, {
      version: 3,
      accion: 'revisar_plazo',
      fecha_limite: '2000-01-01',
      motivo: 'Fecha anterior',
    }),
    400,
    'VALIDACION',
  );
  f = await seguir(p, id, {
    version: 3,
    accion: 'rechazar',
    resolucion: 'No se acreditó la identidad; se documentó el motivo',
  });
  assert.equal(f.solicitud.estado, 'rechazada');
  assert.equal(f.solicitud.identidad_verificada_en, null);
});
test('concurrencia y versión obsoleta no sobrescriben ni crean eventos dobles', async () => {
  const p = await iniciar(),
    c = await crearArco(p),
    ruta = rutaArco + '/' + c.entrada.id;
  const r = await Promise.all([
    pedir('PATCH', ruta, p.token, { version: 1, accion: 'iniciar' }),
    pedir('PATCH', ruta, p.token, { version: 1, accion: 'iniciar' }),
  ]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  const f = arcoDetalleSchema.parse(await (await pedir('GET', ruta, p.token)).json());
  assert.equal(f.historial.length, 2);
});
test('otra empresa y un cambio de rol no pueden registrar seguimiento', async () => {
  const p = await iniciar(),
    b = await iniciar(),
    c = await crearArco(p),
    ruta = rutaArco + '/' + c.entrada.id;
  await error(
    await pedir('PATCH', ruta, b.token, { version: 1, accion: 'iniciar' }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE clave='vendedor' AND empresa_id IS NULL) WHERE id=$1",
      [p.cuenta.membresia_id],
    ),
  );
  await error(
    await pedir('PATCH', ruta, p.token, { version: 1, accion: 'iniciar' }),
    401,
    'NO_AUTENTICADO',
  );
});
test('fallo de bitácora revierte versión, verificación y evento', async () => {
  const p = await iniciar(),
    c = await crearArco(p),
    req = createRequire(import.meta.url);
  /** @type {typeof import('../apps/api/src/common/bitacora.service.js')} */
  const { BitacoraService } = req('../apps/api/dist/common/bitacora.service.js');
  const b = app.get(BitacoraService),
    original = b.registrar;
  b.registrar = () => {
    throw Error('Fallo sintético');
  };
  try {
    assert.equal(
      (
        await pedir('PATCH', rutaArco + '/' + c.entrada.id, p.token, {
          version: 1,
          accion: 'verificar_identidad',
          confirmada: true,
          motivo: 'Revisión declarada',
        })
      ).status,
      500,
    );
  } finally {
    b.registrar = original;
  }
  assert.deepEqual(
    arcoDetalleSchema.parse(
      await (await pedir('GET', rutaArco + '/' + c.entrada.id, p.token)).json(),
    ),
    c.detalle,
  );
});
