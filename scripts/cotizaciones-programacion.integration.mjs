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
