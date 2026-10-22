import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */
const { ConfigService } = req('@nestjs/config');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = req('./dist/jobs/cola-jobs.service.js');
/** @type {typeof import('../apps/api/src/cotizaciones/despachar-vencimientos.service.js')} */
const { DespacharVencimientosService } = req(
  './dist/cotizaciones/despachar-vencimientos.service.js',
);

test('cada empresa programa su revisión sin copiar datos personales', async () => {
  const p = await iniciar();
  const r = await cliente.query(
    'SELECT * FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  assert.equal(r.rowCount, 1);
  assert.deepEqual(Object.keys(r.rows[0]).sort(), [
    'empresa_id',
    'revisar_desde',
    'ultima_publicacion',
  ]);
  assert.equal(r.rows[0].ultima_publicacion, null);
  await cliente.query(
    'UPDATE nucleo_jobs.revision_cotizacion SET revisar_desde=$2 WHERE empresa_id=$1',
    [p.cuenta.id, '2099-01-01'],
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [
      p.cuenta.id,
      'America/Tijuana',
    ]),
  );
  const actualizado = await cliente.query(
    'SELECT revisar_desde FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  assert.ok(actualizado.rows[0].revisar_desde.getTime() < Date.now() + 1000);
});

test('el rol de aplicación no administra la proyección ni su trigger', async () => {
  const r = await cliente.query(`SELECT
    has_table_privilege(current_user,'nucleo_jobs.revision_cotizacion','SELECT') AS leer,
    has_table_privilege(current_user,'nucleo_jobs.revision_cotizacion','UPDATE') AS actualizar,
    has_table_privilege(current_user,'nucleo_jobs.revision_cotizacion','INSERT') AS crear,
    has_table_privilege(current_user,'nucleo_jobs.revision_cotizacion','DELETE') AS borrar,
    has_function_privilege(current_user,'public.programar_revision_cotizacion()','EXECUTE') AS ejecutar`);
  assert.deepEqual(r.rows[0], {
    leer: true,
    actualizar: true,
    crear: false,
    borrar: false,
    ejecutar: false,
  });
  const negocio = await cliente.query('SELECT id FROM empresa');
  assert.equal(negocio.rowCount, 0);
});

test('la cola persiste sus reintentos sin permitir administrar colas', async () => {
  const r = await cliente.query(
    "SELECT retry_limit,expire_seconds FROM nucleo_jobs.queue WHERE name='cotizaciones_vencer'",
  );
  assert.equal(r.rowCount, 1);
  assert.equal(r.rows[0].retry_limit, 5);
  assert.equal(r.rows[0].expire_seconds, 120);
  const permiso = await cliente.query(
    "SELECT has_function_privilege(current_user,'nucleo_jobs.create_queue(text,jsonb)','EXECUTE') AS administrar",
  );
  assert.equal(permiso.rows[0].administrar, false);
});

test('el despacho concurrente publica una sola revisión y respeta medianoche local', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [
      p.cuenta.id,
      'America/Tijuana',
    ]),
  );
  const servicio = new DespacharVencimientosService(
    app.get(PrismaService),
    app.get(ColaJobsService),
  );
  const instante = new Date('2026-11-01T07:00:00Z');
  const resultados = await Promise.all(
    Array.from({ length: 10 }, () => servicio.publicar(p.cuenta.id, instante)),
  );
  assert.equal(resultados.filter(Boolean).length, 1);
  const marca = await cliente.query(
    'SELECT revisar_desde,ultima_publicacion FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  // En Tijuana este día termina después de 25 horas por el cambio de horario.
  assert.equal(marca.rows[0].revisar_desde.toISOString(), '2026-11-02T08:00:00.000Z');
  assert.equal(marca.rows[0].ultima_publicacion.toISOString(), instante.toISOString());
  const jobs = await cliente.query(
    "SELECT data FROM nucleo_jobs.job WHERE name='cotizaciones_vencer' AND data->>'empresa_id'=$1",
    [p.cuenta.id],
  );
  assert.deepEqual(jobs.rows, [{ data: { empresa_id: p.cuenta.id } }]);
  const audit = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT usuario_id FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='cotizacion_vencimiento'",
      [p.cuenta.id],
    ),
  );
  assert.deepEqual(audit.rows, [{ usuario_id: null }]);
  assert.equal(await servicio.publicar(p.cuenta.id, new Date('2026-11-02T07:59:59Z')), false);
  assert.equal(await servicio.publicar(p.cuenta.id, new Date('2026-11-02T08:00:00Z')), true);
});

test('la próxima medianoche respeta un día de 23 horas y recupera revisiones atrasadas', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [
      p.cuenta.id,
      'America/Tijuana',
    ]),
  );
  await cliente.query(
    "UPDATE nucleo_jobs.revision_cotizacion SET revisar_desde='2026-01-01' WHERE empresa_id=$1",
    [p.cuenta.id],
  );
  const servicio = new DespacharVencimientosService(
    app.get(PrismaService),
    app.get(ColaJobsService),
  );
  assert.equal(await servicio.publicar(p.cuenta.id, new Date('2026-03-08T08:00:00Z')), true);
  const r = await cliente.query(
    'SELECT revisar_desde FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  assert.equal(r.rows[0].revisar_desde.toISOString(), '2026-03-09T07:00:00.000Z');
  // Recuperar después de varios días solo requiere una revisión a la fecha actual.
  assert.equal(await servicio.publicar(p.cuenta.id, new Date('2026-03-20T13:00:00Z')), true);
  const nueva = await cliente.query(
    'SELECT revisar_desde FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  assert.equal(nueva.rows[0].revisar_desde.toISOString(), '2026-03-21T07:00:00.000Z');
});

test('un fallo posterior al encolado revierte trabajo, marca y auditoría', async () => {
  const p = await iniciar();
  const leer = () =>
    cliente.query(
      'SELECT revisar_desde,ultima_publicacion FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
      [p.cuenta.id],
    );
  const antes = await leer();
  const base = app.get(PrismaService).cliente;
  const extendido = base.$extends({
    query: {
      bitacoraAuditoria: {
        create: async () => {
          throw new Error('Fallo sintético de auditoría.');
        },
      },
    },
  });
  const proveedor = new PrismaService(app.get(ConfigService));
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  const cola = app.get(ColaJobsService);
  const servicio = new DespacharVencimientosService(proveedor, cola);
  const reloj = new Date('2026-12-01T18:00:00Z');
  await assert.rejects(servicio.publicar(p.cuenta.id, reloj), /Fallo sintético/);
  assert.deepEqual((await leer()).rows, antes.rows);
  const trabajos = await cliente.query(
    "SELECT id FROM nucleo_jobs.job WHERE name='cotizaciones_vencer' AND data->>'empresa_id'=$1",
    [p.cuenta.id],
  );
  assert.equal(trabajos.rowCount, 0);
  assert.equal(
    await new DespacharVencimientosService(app.get(PrismaService), cola).publicar(
      p.cuenta.id,
      reloj,
    ),
    true,
  );
});

test('suspender omite la publicación y reactivar despierta la programación', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [p.cuenta.id]),
  );
  const servicio = new DespacharVencimientosService(
    app.get(PrismaService),
    app.get(ColaJobsService),
  );
  const reloj = new Date('2026-12-01T18:00:00Z');
  assert.equal(await servicio.publicar(p.cuenta.id, reloj), false);
  const jobs = await cliente.query(
    "SELECT id FROM nucleo_jobs.job WHERE name='cotizaciones_vencer' AND data->>'empresa_id'=$1",
    [p.cuenta.id],
  );
  assert.equal(jobs.rowCount, 0);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='activa' WHERE id=$1", [p.cuenta.id]),
  );
  assert.equal(await servicio.publicar(p.cuenta.id, reloj), true);
});

test('cambiar zona horaria recalcula la siguiente medianoche sin conservar el horario anterior', async () => {
  const p = await iniciar();
  const servicio = new DespacharVencimientosService(
    app.get(PrismaService),
    app.get(ColaJobsService),
  );
  const reloj = new Date('2026-12-01T18:00:00Z');
  assert.equal(await servicio.publicar(p.cuenta.id, reloj), true);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [
      p.cuenta.id,
      'America/Cancun',
    ]),
  );
  assert.equal(await servicio.publicar(p.cuenta.id, reloj), true);
  const r = await cliente.query(
    'SELECT revisar_desde FROM nucleo_jobs.revision_cotizacion WHERE empresa_id=$1',
    [p.cuenta.id],
  );
  assert.equal(r.rows[0].revisar_desde.toISOString(), '2026-12-02T05:00:00.000Z');
});
