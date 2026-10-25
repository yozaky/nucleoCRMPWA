import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { setTimeout as esperar } from 'node:timers/promises';
import { app, cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
import { preparar, generador, generar, reloj } from './recordatorios-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/cobranza/recordatorios.worker.js')} */
const { RecordatoriosWorker } = req('./dist/cobranza/recordatorios.worker.js');
/** @type {typeof import('../apps/api/src/cobranza/despachar-recordatorios.service.js')} */
const { DespacharRecordatoriosService } = req('./dist/cobranza/despachar-recordatorios.service.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = req('./dist/jobs/cola-jobs.service.js');
test('un worker que arranca después consume el trabajo durable y no duplica avisos', async () => {
  const { p } = await preparar(),
    d = app.get(DespacharRecordatoriosService),
    original = d.despachar;
  await cliente.query(
    "UPDATE nucleo_jobs.agenda_cobranza SET revisar_desde='1970-01-01' WHERE empresa_id=$1",
    [p.cuenta.id],
  );
  assert.equal(await d.publicar(p.cuenta.id, reloj), true);
  d.despachar = async () => 0;
  const proceso = generador(),
    procesarReal = proceso.procesar;
  // El reloj comercial es fijo; pg-boss conserva su reloj real para recoger el trabajo.
  proceso.procesar = (entrada) => procesarReal.call(proceso, entrada, reloj);
  const worker = new RecordatoriosWorker(app.get(ColaJobsService), d, proceso);
  try {
    await worker.onModuleInit();
    let terminado = false;
    for (let n = 0; n < 150; n++) {
      const r = await cliente.query(
        "SELECT state FROM nucleo_jobs.job WHERE name='cobranza_recordatorios' AND data->>'empresa_id'=$1",
        [p.cuenta.id],
      );
      if (r.rows[0]?.state === 'completed') {
        terminado = true;
        break;
      }
      await esperar(100);
    }
    assert.equal(terminado, true);
    await enEmpresa(p.cuenta.id, async () => {
      assert.equal((await cliente.query('SELECT id FROM recordatorio_cobro')).rowCount, 1);
      assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 1);
    });
    assert.equal((await generar(p)).creadas, 0);
  } finally {
    await worker.onModuleDestroy();
    d.despachar = original;
    proceso.procesar = procesarReal;
  }
});
