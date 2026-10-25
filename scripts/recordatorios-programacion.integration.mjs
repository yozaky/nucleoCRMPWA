import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/cobranza/despachar-recordatorios.service.js')} */
const { DespacharRecordatoriosService } = req('./dist/cobranza/despachar-recordatorios.service.js');
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = req('./dist/jobs/cola-jobs.service.js');
/** @param {string} id */
const marca = (id) =>
  cliente.query(
    'SELECT revisar_desde,ultima_publicacion FROM nucleo_jobs.agenda_cobranza WHERE empresa_id=$1',
    [id],
  );
/** @param {string} id */
const atrasar = (id) =>
  cliente.query(
    "UPDATE nucleo_jobs.agenda_cobranza SET revisar_desde='1970-01-01' WHERE empresa_id=$1",
    [id],
  );
const servicio = () => app.get(DespacharRecordatoriosService);
/** @type {Array<[string,string,string]>} */
const calendarios = [
  ['America/Cancun', '2026-10-25T18:00:00Z', '2026-10-26T14:00:00.000Z'],
  ['America/Tijuana', '2026-03-07T18:00:00Z', '2026-03-08T16:00:00.000Z'],
  ['America/Tijuana', '2026-10-31T17:00:00Z', '2026-11-01T17:00:00.000Z'],
];
for (const [zona, instante, proxima] of calendarios)
  test(`agenda diaria por zona ${zona} desde ${instante}`, async () => {
    const p = await iniciar();
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [p.cuenta.id, zona]),
    );
    await atrasar(p.cuenta.id);
    assert.equal(await servicio().publicar(p.cuenta.id, new Date(instante)), true);
    assert.equal((await marca(p.cuenta.id)).rows[0].revisar_desde.toISOString(), proxima);
  });
test('antes de la hora espera y a las nueve locales publica con auditoría de sistema', async () => {
  const p = await iniciar();
  await atrasar(p.cuenta.id);
  assert.equal(await servicio().publicar(p.cuenta.id, new Date('2026-10-25T14:59:00Z')), false);
  assert.equal(
    (await marca(p.cuenta.id)).rows[0].revisar_desde.toISOString(),
    '2026-10-25T15:00:00.000Z',
  );
  assert.equal(await servicio().publicar(p.cuenta.id, new Date('2026-10-25T15:00:00Z')), true);
  await enEmpresa(p.cuenta.id, async () => {
    const a = await cliente.query(
      "SELECT usuario_id,creado_por FROM bitacora_auditoria WHERE entidad_tipo='cobranza_programacion'",
    );
    assert.deepEqual(a.rows, [{ usuario_id: null, creado_por: null }]);
  });
});
test('diez despachos concurrentes publican una sola fecha sin datos personales', async () => {
  const p = await iniciar();
  await atrasar(p.cuenta.id);
  const r = await Promise.all(
    Array.from({ length: 10 }, () =>
      servicio().publicar(p.cuenta.id, new Date('2026-10-25T18:00:00Z')),
    ),
  );
  assert.equal(r.filter(Boolean).length, 1);
  const jobs = await cliente.query(
    "SELECT data FROM nucleo_jobs.job WHERE name='cobranza_recordatorios' AND data->>'empresa_id'=$1",
    [p.cuenta.id],
  );
  assert.deepEqual(jobs.rows, [{ data: { empresa_id: p.cuenta.id, fecha: '2026-10-25' } }]);
});
test('falla de auditoría revierte trabajo y marca y permite reintentar', async () => {
  const p = await iniciar();
  await atrasar(p.cuenta.id);
  const antes = await marca(p.cuenta.id),
    real = app.get(PrismaService),
    extendido = real.cliente.$extends({
      query: {
        bitacoraAuditoria: {
          create: async () => {
            throw new Error('Fallo sintético de programación.');
          },
        },
      },
    });
  /** @type {InstanceType<typeof PrismaService>} */
  const proveedor = Object.create(real);
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  const s = new DespacharRecordatoriosService(proveedor, app.get(ColaJobsService));
  await assert.rejects(
    s.publicar(p.cuenta.id, new Date('2026-10-25T18:00:00Z')),
    /Fallo sintético/,
  );
  assert.deepEqual((await marca(p.cuenta.id)).rows, antes.rows);
  assert.equal(
    (
      await cliente.query(
        "SELECT id FROM nucleo_jobs.job WHERE name='cobranza_recordatorios' AND data->>'empresa_id'=$1",
        [p.cuenta.id],
      )
    ).rowCount,
    0,
  );
  assert.equal(await servicio().publicar(p.cuenta.id, new Date('2026-10-25T18:00:00Z')), true);
});
test('cambio de configuración y reactivación despiertan una marca futura', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [p.cuenta.id]),
  );
  await atrasar(p.cuenta.id);
  assert.equal(await servicio().publicar(p.cuenta.id, new Date('2026-12-01T18:00:00Z')), false);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='activa' WHERE id=$1", [p.cuenta.id]),
  );
  assert.equal(await servicio().publicar(p.cuenta.id, new Date('2026-12-01T18:00:00Z')), true);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE config_cobranza SET hora_aviso='11:00:00' WHERE empresa_id=$1", [
      p.cuenta.id,
    ]),
  );
  assert.equal(await servicio().publicar(p.cuenta.id, new Date('2026-12-01T15:00:00Z')), false);
  assert.equal(
    (await marca(p.cuenta.id)).rows[0].revisar_desde.toISOString(),
    '2026-12-01T17:00:00.000Z',
  );
});
test('el rol de la API solo administra marcas y no la definición de la cola', async () => {
  const r = await cliente.query(
    "SELECT has_table_privilege(current_user,'nucleo_jobs.agenda_cobranza','INSERT') crear,has_table_privilege(current_user,'nucleo_jobs.agenda_cobranza','DELETE') borrar,has_function_privilege(current_user,'public.programar_cobranza()','EXECUTE') ejecutar",
  );
  assert.deepEqual(r.rows, [{ crear: false, borrar: false, ejecutar: false }]);
  const q = await cliente.query(
    "SELECT retry_limit,expire_seconds FROM nucleo_jobs.queue WHERE name='cobranza_recordatorios'",
  );
  assert.deepEqual(q.rows, [{ retry_limit: 5, expire_seconds: 120 }]);
});
