import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createRequire } from 'node:module';
import { setTimeout as esperar } from 'node:timers/promises';
import { crearId } from '../packages/shared/dist/index.js';
import { app, cliente, proveedoresPrueba } from './auth-fixture.mjs';
import { iniciar, pedir, enEmpresa } from './crm-fixture.mjs';
import { crearAviso } from './notificaciones-fixture.mjs';
import { padre } from './crm-fixture.mjs';
import { nota } from './pagos-fixture.mjs';
import { fechaCalendarioEmpresa } from '../packages/shared/dist/index.js';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/notificaciones/transporte-push.js')} */
const { TransportePush } = req('./dist/notificaciones/transporte-push.js');
/** @type {typeof import('../apps/api/src/notificaciones/entregar-avisos.service.js')} */
const { EntregarAvisosService } = req('./dist/notificaciones/entregar-avisos.service.js');
/** @type {typeof import('../apps/api/src/notificaciones/despachar-push.service.js')} */
const { DespacharPushService } = req('./dist/notificaciones/despachar-push.service.js');
/** @type {typeof import('../apps/api/src/notificaciones/notificaciones.worker.js')} */
const { NotificacionesWorker } = req('./dist/notificaciones/notificaciones.worker.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = req('./dist/jobs/cola-jobs.service.js');
/** @type {import('../packages/shared/dist/index.js').PushRegistrar[]} */ const envios = [];
/** @type {import('../apps/api/src/notificaciones/transporte-push.js').ResultadoPush} */ let resultado =
  'enviada';
proveedoresPrueba.set(TransportePush, {
  disponible: () => true,
  /** @param {import('../packages/shared/dist/index.js').PushRegistrar} e */ async enviar(e) {
    envios.push(e);
    return resultado;
  },
});
beforeEach(() => {
  envios.length = 0;
  resultado = 'enviada';
});
/** @param {Awaited<ReturnType<typeof iniciar>>} p */
async function dispositivo(p) {
  const id = crearId();
  assert.equal(
    (await pedir('POST', 'dispositivos', p.token, { id, plataforma: 'web' })).status,
    201,
  );
  assert.equal(
    (
      await pedir('POST', `dispositivos/${id}/push`, p.token, {
        tipo: 'webpush',
        endpoint: 'https://fcm.googleapis.com/sintetico-' + id,
        claves: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) },
      })
    ).status,
    201,
  );
  return id;
}
test('entrega una vez por dispositivo y separa dos empresas', async () => {
  const a = await iniciar(),
    b = await iniciar();
  await dispositivo(a);
  await dispositivo(b);
  const id = await crearAviso(a);
  await crearAviso(b);
  const entrega = app.get(EntregarAvisosService);
  const simultaneas = await Promise.all([
    entrega.procesar(a.cuenta.id),
    entrega.procesar(a.cuenta.id),
  ]);
  assert.equal(
    simultaneas.reduce((s, n) => s + n, 0),
    1,
  );
  assert.equal(await entrega.procesar(a.cuenta.id), 0);
  assert.equal(envios.length, 1);
  await enEmpresa(b.cuenta.id, async () =>
    assert.equal((await cliente.query('SELECT * FROM notificacion_entrega')).rowCount, 0),
  );
  await enEmpresa(a.cuenta.id, async () => {
    const r = await cliente.query(
      'SELECT estado,intentos FROM notificacion_entrega WHERE notificacion_id=$1',
      [id],
    );
    assert.equal(r.rows[0].estado, 'enviada');
    assert.equal(r.rows[0].intentos, 1);
    assert.ok(
      (await cliente.query('SELECT push_enviada_en FROM notificacion WHERE id=$1', [id])).rows[0]
        .push_enviada_en,
    );
  });
  assert.equal(await entrega.procesar(b.cuenta.id), 1);
});
test('reintenta después de la espera, no repite aceptados y retira suscripciones caducadas', async () => {
  const p = await iniciar();
  await dispositivo(p);
  const n = await crearAviso(p),
    entrega = app.get(EntregarAvisosService);
  resultado = 'reintentar';
  assert.equal(await entrega.procesar(p.cuenta.id), 0);
  assert.equal(envios.length, 1);
  await entrega.procesar(p.cuenta.id);
  assert.equal(envios.length, 1);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE notificacion_entrega SET proximo_intento=clock_timestamp()-interval '1 second' WHERE notificacion_id=$1",
      [n],
    ),
  );
  resultado = 'enviada';
  assert.equal(await entrega.procesar(p.cuenta.id), 1);
  assert.equal(envios.length, 2);
  await crearAviso(p);
  resultado = 'caducada';
  assert.equal(await entrega.procesar(p.cuenta.id), 0);
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query(
          'SELECT p.id FROM push_suscripcion p JOIN dispositivo d ON d.id=p.dispositivo_id WHERE d.usuario_id=$1 AND p.activa',
          [p.cuenta.usuario_id],
        )
      ).rowCount,
      0,
    ),
  );
});
test('no envía avisos leídos, históricos, sesiones cerradas o suscripciones vencidas', async () => {
  const p = await iniciar();
  await dispositivo(p);
  const n = await crearAviso(p),
    entrega = app.get(EntregarAvisosService);
  await pedir('PATCH', `notificaciones/${n}/leer`, p.token, { version: 1 });
  await entrega.procesar(p.cuenta.id);
  assert.equal(envios.length, 0);
  const viejo = await crearAviso(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE notificacion SET creado_en=clock_timestamp()-interval '2 days' WHERE id=$1",
      [viejo],
    ),
  );
  await entrega.procesar(p.cuenta.id);
  assert.equal(envios.length, 0);
  await crearAviso(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await entrega.procesar(p.cuenta.id);
  assert.equal(envios.length, 0);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE sesion SET revocada_en=clock_timestamp() WHERE usuario_id=$1', [
      p.cuenta.usuario_id,
    ]),
  );
  await crearAviso(p);
  await entrega.procesar(p.cuenta.id);
  assert.equal(envios.length, 0);
});
test('pg-boss conserva el trabajo y un worker posterior lo completa con transporte simulado', async () => {
  const p = await iniciar();
  await dispositivo(p);
  await crearAviso(p);
  const despacho = app.get(DespacharPushService),
    real = despacho.despachar;
  assert.equal(await despacho.publicar(p.cuenta.id), true);
  assert.equal(await despacho.publicar(p.cuenta.id), false);
  despacho.despachar = async () => 0;
  const worker = new NotificacionesWorker(
    app.get(ColaJobsService),
    despacho,
    app.get(EntregarAvisosService),
  );
  try {
    await worker.onModuleInit();
    let completado = false;
    for (let i = 0; i < 120; i++) {
      const r = await cliente.query(
        "SELECT state FROM nucleo_jobs.job WHERE name='notificaciones_push' AND data->>'empresa_id'=$1",
        [p.cuenta.id],
      );
      if (r.rows[0]?.state === 'completed') {
        completado = true;
        break;
      }
      await esperar(100);
    }
    assert.equal(completado, true);
    assert.equal(envios.length, 1);
  } finally {
    await worker.onModuleDestroy();
    despacho.despachar = real;
  }
});
test('tras cinco fallos la entrega queda agotada y no se vuelve a enviar', async () => {
  const p = await iniciar();
  await dispositivo(p);
  const n = await crearAviso(p),
    entrega = app.get(EntregarAvisosService);
  resultado = 'reintentar';
  for (let i = 0; i < 5; i++) {
    await entrega.procesar(p.cuenta.id);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "UPDATE notificacion_entrega SET proximo_intento=clock_timestamp()-interval '1 second' WHERE notificacion_id=$1",
        [n],
      ),
    );
  }
  await entrega.procesar(p.cuenta.id);
  assert.equal(envios.length, 5);
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (await cliente.query('SELECT estado FROM notificacion_entrega WHERE notificacion_id=$1', [n]))
        .rows[0].estado,
      'agotada',
    ),
  );
});
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c */
async function cobro(p, c) {
  const hoy = fechaCalendarioEmpresa(new Date(), 'America/Mexico_City'),
    n = await nota(p, c, '10.01', hoy),
    id = crearId();
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO recordatorio_cobro(empresa_id,id,cliente_id,nota_venta_id,destinatario_id,programado_para,tipo,estado) VALUES($1,$2,$3,$4,$5,$6,'vence_hoy','notificado')",
      [p.cuenta.id, id, c, n.id, p.cuenta.membresia_id, hoy],
    );
    await cliente.query(
      "INSERT INTO notificacion(empresa_id,usuario_id,tipo,titulo,cuerpo,ref_tipo,ref_id) VALUES($1,$2,'cobro','Aviso','Consulta Cobranza','recordatorio_cobro',$3)",
      [p.cuenta.id, p.cuenta.usuario_id, id],
    );
  });
}
test('cobranza revalida consentimiento y permisos después de crear el recordatorio', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await dispositivo(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query('UPDATE cliente SET acepta_contacto=true WHERE id=$1', [c]);
    await cliente.query('UPDATE config_cobranza SET notificar_push=true WHERE empresa_id=$1', [
      p.cuenta.id,
    ]);
  });
  await cobro(p, c);
  const entrega = app.get(EntregarAvisosService);
  assert.equal(await entrega.procesar(p.cuenta.id), 1);
  await cobro(p, c);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET acepta_contacto=false WHERE id=$1', [c]),
  );
  assert.equal(await entrega.procesar(p.cuenta.id), 0);
  assert.equal(envios.length, 1);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET acepta_contacto=true WHERE id=$1', [c]),
  );
  await cobro(p, c);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='contador') WHERE id=$1",
      [p.cuenta.membresia_id],
    ),
  );
  assert.equal(await entrega.procesar(p.cuenta.id), 0);
  assert.equal(envios.length, 1);
});
test('tareas respeta la asignación y la privacidad actual del cliente del vendedor', async () => {
  const p = await iniciar('vendedor'),
    c = await padre(p);
  await dispositivo(p);
  for (let i = 0; i < 2; i++) {
    await enEmpresa(p.cuenta.id, async () => {
      const r = await cliente.query(
        "INSERT INTO tarea(empresa_id,cliente_id,asignada_a,titulo) VALUES($1,$2,$3,'Tarea sintética') RETURNING id",
        [p.cuenta.id, c, p.cuenta.membresia_id],
      );
      await cliente.query(
        "INSERT INTO notificacion(empresa_id,usuario_id,tipo,titulo,cuerpo,ref_tipo,ref_id) VALUES($1,$2,'tarea','Aviso','Consulta Tareas','tarea',$3)",
        [p.cuenta.id, p.cuenta.usuario_id, r.rows[0].id],
      );
      if (i === 1) await cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [c]);
    });
    assert.equal(await app.get(EntregarAvisosService).procesar(p.cuenta.id), i === 0 ? 1 : 0);
  }
  assert.equal(envios.length, 1);
});
