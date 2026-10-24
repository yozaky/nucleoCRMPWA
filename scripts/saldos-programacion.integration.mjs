import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { setTimeout as esperar } from 'node:timers/promises';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa, padre } from './crm-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */
const { ColaJobsService } = req('./dist/jobs/cola-jobs.service.js');
/** @type {typeof import('../apps/api/src/cobranza/despachar-saldos.service.js')} */
const { DespacharSaldosService } = req('./dist/cobranza/despachar-saldos.service.js');
/** @type {typeof import('../apps/api/src/cobranza/saldos.worker.js')} */
const { SaldosWorker } = req('./dist/cobranza/saldos.worker.js');
/** @type {typeof import('../apps/api/src/cobranza/verificar-saldos.service.js')} */
const { VerificarSaldosService } = req('./dist/cobranza/verificar-saldos.service.js');
const servicio = () => new DespacharSaldosService(app.get(PrismaService), app.get(ColaJobsService));
/** @param {string} id */
const marca = (id) =>
  cliente.query(
    'SELECT revisar_desde,ultima_publicacion FROM nucleo_jobs.revision_saldo WHERE empresa_id=$1',
    [id],
  );

/** @type {Array<[string,string,string]>} */
const calendarios = [
  ['America/Mexico_City', '2026-12-01T18:00:00Z', '2026-12-02T09:00:00.000Z'],
  ['America/Cancun', '2026-12-01T18:00:00Z', '2026-12-02T08:00:00.000Z'],
  ['America/Tijuana', '2026-03-07T11:00:00Z', '2026-03-08T10:00:00.000Z'],
  ['America/Tijuana', '2026-10-31T10:00:00Z', '2026-11-01T11:00:00.000Z'],
];
for (const [zona, instante, proxima] of calendarios)
  test(`calendario nocturno de ${zona} desde ${instante}`, async () => {
    const p = await iniciar();
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [p.cuenta.id, zona]),
    );
    await cliente.query(
      "UPDATE nucleo_jobs.revision_saldo SET revisar_desde='2026-01-01' WHERE empresa_id=$1",
      [p.cuenta.id],
    );
    const s = servicio();
    assert.equal(await s.publicar(p.cuenta.id, new Date(instante)), true);
    assert.equal((await marca(p.cuenta.id)).rows[0].revisar_desde.toISOString(), proxima);
    assert.equal(await s.publicar(p.cuenta.id, new Date(new Date(proxima).getTime() - 1)), false);
    assert.equal(await s.publicar(p.cuenta.id, new Date(proxima)), true);
  });

test('diez despachos publican una revisión auditada y programan las tres de la mañana locales', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET zona_horaria='America/Tijuana' WHERE id=$1", [p.cuenta.id]),
  );
  const reloj = new Date('2026-11-01T07:00:00Z'),
    s = servicio();
  const resultados = await Promise.all(
    Array.from({ length: 10 }, () => s.publicar(p.cuenta.id, reloj)),
  );
  assert.equal(resultados.filter(Boolean).length, 1);
  assert.equal(
    (await marca(p.cuenta.id)).rows[0].revisar_desde.toISOString(),
    '2026-11-02T11:00:00.000Z',
  );
  const jobs = await cliente.query(
    "SELECT data FROM nucleo_jobs.job WHERE name='saldos_verificar' AND data->>'empresa_id'=$1",
    [p.cuenta.id],
  );
  assert.deepEqual(jobs.rows, [{ data: { empresa_id: p.cuenta.id } }]);
  const auditoria = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT usuario_id,creado_por FROM bitacora_auditoria WHERE entidad_tipo='saldo_programacion'",
    ),
  );
  assert.deepEqual(auditoria.rows, [{ usuario_id: null, creado_por: null }]);
  assert.equal(await s.publicar(p.cuenta.id, new Date('2026-11-02T10:59:59Z')), false);
  assert.equal(await s.publicar(p.cuenta.id, new Date('2026-11-02T11:00:00Z')), true);
});
test('un fallo de auditoría revierte publicación y marca y permite reintentar', async () => {
  const p = await iniciar(),
    antes = await marca(p.cuenta.id),
    real = app.get(PrismaService);
  const extendido = real.cliente.$extends({
    query: {
      bitacoraAuditoria: {
        create: async () => {
          throw new Error('Fallo sintético.');
        },
      },
    },
  });
  const proveedor = Object.create(real);
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  const s = new DespacharSaldosService(proveedor, app.get(ColaJobsService));
  const reloj = new Date('2026-12-01T18:00:00Z');
  await assert.rejects(s.publicar(p.cuenta.id, reloj), /Fallo sintético/);
  assert.deepEqual((await marca(p.cuenta.id)).rows, antes.rows);
  assert.equal(
    (
      await cliente.query(
        "SELECT id FROM nucleo_jobs.job WHERE name='saldos_verificar' AND data->>'empresa_id'=$1",
        [p.cuenta.id],
      )
    ).rowCount,
    0,
  );
  assert.equal(await servicio().publicar(p.cuenta.id, reloj), true);
});
test('suspender omite trabajo y reactivar despierta una revisión atrasada', async () => {
  const p = await iniciar(),
    s = servicio(),
    reloj = new Date('2026-12-01T18:00:00Z');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [p.cuenta.id]),
  );
  assert.equal(await s.publicar(p.cuenta.id, reloj), false);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='activa' WHERE id=$1", [p.cuenta.id]),
  );
  assert.equal(await s.publicar(p.cuenta.id, reloj), true);
});

test(
  'el consumidor real de pg-boss verifica un trabajo durable sin abrir HTTP adicional',
  { timeout: 20000 },
  async () => {
    const p = await iniciar(),
      c = await padre(p),
      colas = app.get(ColaJobsService);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE cliente SET saldo_cache=0.01 WHERE id=$1', [c]),
    );
    const despachador = servicio();
    // Solo se programa esta empresa sintética; el consumidor y la cola son reales.
    despachador.despachar = async () => 0;
    const worker = new SaldosWorker(
      colas,
      despachador,
      new VerificarSaldosService(app.get(PrismaService)),
    );
    await worker.onModuleInit();
    try {
      const cola = await colas.obtener();
      // Las pruebas de calendario dejaron trabajos propios en la misma cola.
      // La prioridad evita que su cantidad vuelva variable el tiempo de esta comprobación.
      const id = await cola.send(
        'saldos_verificar',
        { empresa_id: p.cuenta.id },
        { priority: 100 },
      );
      assert.ok(id);
      let estado;
      const limite = Date.now() + 15000;
      do {
        estado = (await cliente.query('SELECT state FROM nucleo_jobs.job WHERE id=$1', [id]))
          .rows[0]?.state;
        if (estado === 'completed') break;
        await esperar(100);
      } while (Date.now() < limite);
      assert.equal(estado, 'completed');
      const e = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT entidad_id,esperado FROM nucleo_jobs.diferencia_saldo'),
      );
      assert.deepEqual(e.rows, [{ entidad_id: c, esperado: { saldo_cache: '0.00' } }]);
    } finally {
      await worker.onModuleDestroy();
    }
  },
);
