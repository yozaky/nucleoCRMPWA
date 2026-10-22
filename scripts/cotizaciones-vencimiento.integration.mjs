import assert from 'node:assert/strict';
import { crearId, lineaTiempoRespuestaSchema } from '../packages/shared/dist/index.js';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, pedir, error, descargar } from './crm-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/cotizaciones/vencer-cotizaciones.service.js')} */
const { VencerCotizacionesService } = req('./dist/cotizaciones/vencer-cotizaciones.service.js');

/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string|null} vigencia @param {boolean} eliminada @param {boolean} propia */
async function enviada(p, vigencia, eliminada = false, propia = false) {
  const clienteId = await padre(p);
  const id = crearId();
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO cotizacion(id,empresa_id,cliente_id,folio,fecha_emision,vigencia_hasta,subtotal,impuestos_total,total,vendedor_id)
      VALUES($1,$2,$3,$4,'2026-01-01',$5,15.02,2.40,17.42,$6)`,
      [id, p.cuenta.id, clienteId, `COT-${id}`, vigencia, propia ? p.cuenta.membresia_id : null],
    );
    await cliente.query(
      `INSERT INTO cotizacion_partida(empresa_id,cotizacion_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida)
       VALUES($1,$2,0,'Servicio sintético histórico','servicio',1.500,10.01,false,0,0.16,15.02,2.40,17.42)`,
      [p.cuenta.id, id],
    );
    if (eliminada)
      await cliente.query('UPDATE cotizacion SET eliminado_en=now() WHERE id=$1', [id]);
    await cliente.query(
      "UPDATE cotizacion SET estado='enviada', enviada_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, id],
    );
  });
  return id;
}
test('el vendedor consulta el vencimiento automático de su cotización en REST y sync', async () => {
  const p = await iniciar('vendedor');
  const propia = await enviada(p, '2026-10-20', false, true),
    ajena = await enviada(p, '2026-10-20');
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  assert.equal(
    await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-22T18:00:00Z')),
    2,
  );
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT id,cliente_id FROM cotizacion WHERE id=$1', [propia]),
  );
  const r = await pedir('GET', `clientes/${filas.rows[0].cliente_id}/linea-de-tiempo`, p.token);
  assert.equal(r.status, 200);
  const cuerpo = lineaTiempoRespuestaSchema.parse(await r.json());
  assert.ok(cuerpo.datos.some((a) => a.ref_id === propia && a.autor_id === null));
  const copia = await descargar(p.token);
  assert.ok(copia.cambios.some((c) => c.entidad === 'actividad' && c.datos?.['ref_id'] === propia));
  assert.ok(!copia.cambios.some((c) => c.entidad === 'actividad' && c.datos?.['ref_id'] === ajena));
});

test('solo vencen las enviadas cuya vigencia terminó en la fecha local', async () => {
  const p = await iniciar();
  const vieja = await enviada(p, '2026-10-20');
  const hoy = await enviada(p, '2026-10-21');
  const abierta = await enviada(p, null);
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  assert.equal(
    await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
    1,
  );
  assert.equal(
    await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
    0,
  );
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT id,estado,version,actualizado_por FROM cotizacion WHERE empresa_id=$1 ORDER BY id',
      [p.cuenta.id],
    ),
  );
  const porId = new Map(r.rows.map((f) => [f.id, f]));
  assert.equal(porId.get(vieja).estado, 'vencida');
  assert.equal(porId.get(vieja).version, 3);
  assert.equal(porId.get(vieja).actualizado_por, null);
  assert.equal(porId.get(hoy).estado, 'enviada');
  assert.equal(porId.get(abierta).estado, 'enviada');
  const audit = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT usuario_id,creado_por FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_id=$2',
      [p.cuenta.id, vieja],
    ),
  );
  assert.deepEqual(audit.rows, [{ usuario_id: null, creado_por: null }]);
  const actividad = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT resumen,autor_id FROM actividad WHERE empresa_id=$1 AND ref_id=$2', [
      p.cuenta.id,
      vieja,
    ]),
  );
  assert.deepEqual(actividad.rows, [
    { resumen: 'Cotización vencida automáticamente.', autor_id: null },
  ]);
});

test('un trabajo estricto y la transacción RLS no alcanzan otra empresa', async () => {
  const a = await iniciar(),
    b = await iniciar();
  const idA = await enviada(a, '2026-10-20'),
    idB = await enviada(b, '2026-10-20');
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  const reloj = new Date('2026-10-21T18:00:00Z');
  assert.equal(
    await servicio.procesar({ empresa_id: a.cuenta.id, usuario_id: b.cuenta.usuario_id }, reloj),
    0,
  );
  assert.equal(await servicio.procesar({ empresa_id: a.cuenta.id }, reloj), 1);
  const r = await enEmpresa(b.cuenta.id, () =>
    cliente.query('SELECT id,estado FROM cotizacion WHERE id=ANY($1::uuid[])', [[idA, idB]]),
  );
  assert.deepEqual(r.rows, [{ id: idB, estado: 'enviada' }]);
  assert.equal((await cliente.query('SELECT id FROM cotizacion')).rowCount, 0);
});

/** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */
const { ConfigService } = req('@nestjs/config');
/** @type {typeof import('../apps/api/node_modules/@nestjs/testing/index.js')} */
const { Test } = req('@nestjs/testing');
/** @type {typeof import('../apps/api/src/app.module.js')} */
const { WorkerModule } = req('./dist/app.module.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = req('./dist/jobs/cola-jobs.service.js');
/** @type {typeof import('../apps/api/src/cotizaciones/despachar-vencimientos.service.js')} */
const { DespacharVencimientosService } = req(
  './dist/cotizaciones/despachar-vencimientos.service.js',
);

/** @param {object} clienteExtendido */
function conCliente(clienteExtendido) {
  const proveedor = new PrismaService(app.get(ConfigService));
  Object.defineProperty(proveedor, 'cliente', { value: clienteExtendido });
  return proveedor;
}

// Primero el consumidor real para que no compita con trabajos de otros casos de esta suite.
test('worker NestJS real consume la revisión y cierra sin publicar HTTP', async () => {
  const p = await iniciar();
  const id = await enviada(p, '2026-01-02');
  const despacho = new DespacharVencimientosService(
    app.get(PrismaService),
    app.get(ColaJobsService),
  );
  const worker = await Test.createTestingModule({ imports: [WorkerModule] })
    .overrideProvider(ConfigService)
    .useValue(app.get(ConfigService))
    .overrideProvider(DespacharVencimientosService)
    .useValue({ despachar: () => despacho.publicar(p.cuenta.id).then(Number) })
    .compile();
  try {
    await worker.init();
    assert.equal('getHttpServer' in worker, false);
    let listo = false;
    for (let i = 0; i < 160; i++) {
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT estado FROM cotizacion WHERE id=$1', [id]),
      );
      const q = await cliente.query(
        "SELECT state FROM nucleo_jobs.job WHERE name='cotizaciones_vencer' AND data->>'empresa_id'=$1",
        [p.cuenta.id],
      );
      if (r.rows[0].estado === 'vencida' && q.rows[0]?.state === 'completed') {
        listo = true;
        break;
      }
      await esperar(50);
    }
    assert.equal(listo, true, 'El worker debe terminar el vencimiento dentro del plazo.');
  } finally {
    await worker.close();
  }
});

test('Cancún, México y Tijuana vencen al cruzar sus propias medianoches', async () => {
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  const empresas = [];
  for (const zona of ['America/Cancun', 'America/Mexico_City', 'America/Tijuana']) {
    const p = await iniciar();
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [p.cuenta.id, zona]),
    );
    await enviada(p, '2026-10-20');
    empresas.push(p);
  }
  for (const [hora, esperados] of [
    ['2026-10-21T04:59:59Z', [0, 0, 0]],
    ['2026-10-21T05:00:00Z', [1, 0, 0]],
    ['2026-10-21T06:00:00Z', [0, 1, 0]],
    ['2026-10-21T07:00:00Z', [0, 0, 1]],
  ]) {
    const cantidades = [];
    for (const p of empresas)
      cantidades.push(await servicio.procesar({ empresa_id: p.cuenta.id }, new Date(String(hora))));
    assert.deepEqual(cantidades, esperados);
  }
});

test('el vencimiento conserva estados finales, borradores, eliminadas y snapshots', async () => {
  const p = await iniciar();
  const ids = [];
  for (const estado of [
    'borrador',
    'aceptada',
    'rechazada',
    'convertida',
    'eliminada',
    'enviada',
  ]) {
    const id = await enviada(p, '2026-10-20', estado === 'eliminada');
    ids.push(id);
    await enEmpresa(p.cuenta.id, async () => {
      // Crear otro borrador evita transiciones inversas prohibidas por la base.
      if (estado === 'borrador') {
        await cliente.query(
          "INSERT INTO cotizacion(empresa_id,cliente_id,folio,fecha_emision,vigencia_hasta) SELECT empresa_id,cliente_id,'COT-BOR-'||right(folio,8),'2026-01-01',vigencia_hasta FROM cotizacion WHERE id=$1",
          [id],
        );
        await cliente.query("UPDATE cotizacion SET estado='rechazada' WHERE id=$1", [id]);
      } else if (estado === 'aceptada' || estado === 'convertida') {
        await cliente.query("UPDATE cotizacion SET estado='aceptada' WHERE id=$1", [id]);
        if (estado === 'convertida')
          await cliente.query("UPDATE cotizacion SET estado='convertida' WHERE id=$1", [id]);
      } else if (estado === 'rechazada')
        await cliente.query("UPDATE cotizacion SET estado='rechazada' WHERE id=$1", [id]);
    });
  }
  const partidasAntes = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT * FROM cotizacion_partida ORDER BY id'),
  );
  const anterior = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT * FROM cotizacion ORDER BY id'),
  );
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  assert.equal(
    await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
    1,
  );
  const posterior = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT * FROM cotizacion ORDER BY id'),
  );
  const partidasDespues = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT * FROM cotizacion_partida ORDER BY id'),
  );
  assert.deepEqual(partidasDespues.rows, partidasAntes.rows);
  for (let i = 0; i < anterior.rows.length; i++) {
    const antes = anterior.rows[i],
      despues = posterior.rows[i];
    if (antes.id !== ids.at(-1)) assert.deepEqual(despues, antes);
    else {
      assert.equal(despues.estado, 'vencida');
      assert.equal(despues.version, antes.version + 1);
      for (const campo of [
        'folio',
        'folio_local',
        'total',
        'subtotal',
        'impuestos_total',
        'descuento_total',
        'enviada_en',
        'aceptada_en',
        'fecha_emision',
        'vigencia_hasta',
        'cliente_id',
        'creado_por',
      ])
        assert.deepEqual(despues[campo], antes[campo]);
    }
  }
});

test('cinco consumidores concurrentes vencen 450 documentos sin duplicar evidencia', async () => {
  const p = await iniciar();
  const c = await padre(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO cotizacion(empresa_id,cliente_id,folio,fecha_emision,vigencia_hasta) SELECT $1,$2,'COT-LOTE-'||g,'2026-01-01','2026-10-20' FROM generate_series(1,450) g",
      [p.cuenta.id, c],
    );
    await cliente.query("UPDATE cotizacion SET estado='enviada' WHERE empresa_id=$1", [
      p.cuenta.id,
    ]);
  });
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  const cantidades = await Promise.all(
    Array.from({ length: 5 }, () =>
      servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
    ),
  );
  assert.equal(
    cantidades.reduce((a, b) => a + b, 0),
    450,
  );
  assert.ok(cantidades.every((n) => n <= 200));
  assert.equal(
    await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
    0,
  );
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM cotizacion WHERE estado='vencida' AND version=3) documentos,(SELECT count(*)::int FROM actividad) actividades,(SELECT count(*)::int FROM bitacora_auditoria WHERE entidad_tipo='cotizacion') eventos",
    ),
  );
  assert.deepEqual(r.rows, [{ documentos: 450, actividades: 450, eventos: 450 }]);
});

for (const dependencia of ['auditoria', 'actividad'])
  test('un fallo de ' + dependencia + ' revierte estado, versión y evidencias', async () => {
    const p = await iniciar();
    const id = await enviada(p, '2026-10-20');
    const base = app.get(PrismaService).cliente;
    const fallar = async () => {
      throw new Error('Fallo sintético privado.');
    };
    const extendido =
      dependencia === 'auditoria'
        ? base.$extends({ query: { bitacoraAuditoria: { createMany: fallar } } })
        : base.$extends({ query: { actividad: { createMany: fallar } } });
    const servicio = new VencerCotizacionesService(conCliente(extendido));
    await assert.rejects(
      servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
      /Fallo sintético/,
    );
    const r = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "SELECT estado,version,(SELECT count(*)::int FROM actividad) actividades,(SELECT count(*)::int FROM bitacora_auditoria WHERE entidad_tipo='cotizacion') eventos FROM cotizacion WHERE id=$1",
        [id],
      ),
    );
    assert.deepEqual(r.rows, [{ estado: 'enviada', version: 2, actividades: 0, eventos: 0 }]);
    assert.equal(
      await new VencerCotizacionesService(app.get(PrismaService)).procesar(
        { empresa_id: p.cuenta.id },
        new Date('2026-10-21T18:00:00Z'),
      ),
      1,
    );
  });

test('empresa suspendida no cambia documentos y el pool no conserva el contexto', async () => {
  const p = await iniciar();
  const id = await enviada(p, '2026-10-20');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [p.cuenta.id]),
  );
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  assert.equal(
    await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
    0,
  );
  assert.equal(await servicio.procesar({ empresa_id: crearId() }), 0);
  for (const entrada of [
    null,
    {},
    { empresa_id: 'invalida' },
    { empresa_id: p.cuenta.id, fecha: '2099-01-01' },
  ])
    assert.equal(await servicio.procesar(entrada), 0);
  await assert.rejects(
    servicio.procesar({ empresa_id: p.cuenta.id }, new Date('invalida')),
    /reloj/,
  );
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT estado FROM cotizacion WHERE id=$1', [id]),
  );
  assert.equal(r.rows[0].estado, 'enviada');
  const filas = await app.get(PrismaService).cliente.$queryRaw`SELECT id FROM cotizacion`;
  assert.deepEqual(filas, []);
});

test('la consulta REST muestra el vencimiento y un comando con versión anterior no lo revierte', async () => {
  const p = await iniciar();
  const id = await enviada(p, '2026-01-02');
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  assert.equal(await servicio.procesar({ empresa_id: p.cuenta.id }), 1);
  const r = await pedir('GET', 'cotizaciones/' + id, p.token);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.cotizacion.estado, 'vencida');
  assert.equal(d.cotizacion.version, 3);
  await error(
    await pedir('POST', 'cotizaciones/' + id + '/aceptar', p.token, { version: 2 }),
    409,
    'VERSION_CONFLICT',
  );
  const ajena = await iniciar();
  await error(await pedir('GET', 'cotizaciones/' + id, ajena.token), 404, 'NO_ENCONTRADO');
});

test('bajar de plan o entrar en consulta conserva el mantenimiento automático', async () => {
  for (const estado of ['activa', 'vencida']) {
    const p = await iniciar();
    await enviada(p, '2026-10-20');
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='gratis'),estado=$2 WHERE empresa_id=$1",
        [p.cuenta.id, estado],
      ),
    );
    const servicio = new VencerCotizacionesService(app.get(PrismaService));
    assert.equal(
      await servicio.procesar({ empresa_id: p.cuenta.id }, new Date('2026-10-21T18:00:00Z')),
      1,
    );
  }
});

/** @type {typeof import('../apps/api/src/cotizaciones/vencimiento.worker.js')} */
const { VencimientoWorker } = req('./dist/cotizaciones/vencimiento.worker.js');
test('pg-boss recupera una ejecución interrumpida y el reintento no duplica el vencimiento', async () => {
  const p = await iniciar();
  const id = await enviada(p, '2026-01-02');
  const colas = app.get(ColaJobsService);
  const cola = await colas.obtener();
  const jobId = await cola.send('cotizaciones_vencer', { empresa_id: p.cuenta.id });
  assert.ok(jobId);
  const activos = await cola.fetch('cotizaciones_vencer', { batchSize: 1, includeMetadata: true });
  assert.equal(activos[0]?.id, jobId);
  await cliente.query(
    "UPDATE nucleo_jobs.job SET started_on=now()-interval '5 minutes' WHERE id=$1",
    [jobId],
  );
  await cola.supervise('cotizaciones_vencer', { reindex: false });
  const recuperado = await cliente.query('SELECT state FROM nucleo_jobs.job WHERE id=$1', [jobId]);
  assert.equal(recuperado.rows[0].state, 'retry');
  await cliente.query('UPDATE nucleo_jobs.job SET start_after=now() WHERE id=$1', [jobId]);
  const despacho = new DespacharVencimientosService(app.get(PrismaService), colas);
  despacho.despachar = async () => 0;
  const servicio = new VencerCotizacionesService(app.get(PrismaService));
  const worker = new VencimientoWorker(colas, despacho, servicio);
  try {
    await worker.onModuleInit();
    let terminado = false;
    for (let i = 0; i < 160; i++) {
      const r = await cliente.query('SELECT state,retry_count FROM nucleo_jobs.job WHERE id=$1', [
        jobId,
      ]);
      if (r.rows[0].state === 'completed') {
        assert.equal(r.rows[0].retry_count, 1);
        terminado = true;
        break;
      }
      await esperar(50);
    }
    assert.equal(terminado, true);
    assert.equal(await servicio.procesar({ empresa_id: p.cuenta.id }), 0);
    const r = await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        'SELECT estado,version,(SELECT count(*)::int FROM actividad WHERE ref_id=$1) actividades,(SELECT count(*)::int FROM bitacora_auditoria WHERE entidad_id=$1) eventos FROM cotizacion WHERE id=$1',
        [id],
      ),
    );
    assert.deepEqual(r.rows, [{ estado: 'vencida', version: 3, actividades: 1, eventos: 1 }]);
  } finally {
    await worker.onModuleDestroy();
  }
});
