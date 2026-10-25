import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { setTimeout as esperar } from 'node:timers/promises';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */ const { PrismaService } =
  req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */ const {
  ColaJobsService,
} = req('./dist/jobs/cola-jobs.service.js');
/** @type {typeof import('../apps/api/src/inventario/despachar-inventario.service.js')} */ const {
  DespacharInventarioService,
} = req('./dist/inventario/despachar-inventario.service.js');
/** @type {typeof import('../apps/api/src/inventario/inventario.worker.js')} */ const {
  InventarioWorker,
} = req('./dist/inventario/inventario.worker.js');
/** @type {typeof import('../apps/api/src/inventario/verificar-inventario.service.js')} */ const {
  VerificarInventarioService,
} = req('./dist/inventario/verificar-inventario.service.js');
const servicio = () =>
  new DespacharInventarioService(app.get(PrismaService), app.get(ColaJobsService));
/** @param {string} id */ const marca = (id) =>
  cliente.query(
    'SELECT revisar_desde,ultima_publicacion FROM nucleo_jobs.revision_inventario WHERE empresa_id=$1',
    [id],
  );
/** @type {Array<[string,string,string]>} */ const calendarios = [
  ['America/Mexico_City', '2026-12-01T18:00:00Z', '2026-12-02T09:00:00.000Z'],
  ['America/Cancun', '2026-12-01T18:00:00Z', '2026-12-02T08:00:00.000Z'],
  ['America/Tijuana', '2026-03-07T11:00:00Z', '2026-03-08T10:00:00.000Z'],
  ['America/Tijuana', '2026-10-31T10:00:00Z', '2026-11-01T11:00:00.000Z'],
  ['America/Mexico_City', '2026-12-01T07:00:00Z', '2026-12-01T09:00:00.000Z'],
];
for (const [zona, instante, proxima] of calendarios)
  test(`revisión de inventario en ${zona} desde ${instante}`, async () => {
    const p = await iniciar('dueno', 'negocio');
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE empresa SET zona_horaria=$2 WHERE id=$1', [p.cuenta.id, zona]),
    );
    await cliente.query(
      "UPDATE nucleo_jobs.revision_inventario SET revisar_desde='2026-01-01' WHERE empresa_id=$1",
      [p.cuenta.id],
    );
    const s = servicio();
    assert.equal(await s.publicar(p.cuenta.id, new Date(instante)), true);
    assert.equal((await marca(p.cuenta.id)).rows[0].revisar_desde.toISOString(), proxima);
    assert.equal(await s.publicar(p.cuenta.id, new Date(new Date(proxima).getTime() - 1)), false);
    assert.equal(await s.publicar(p.cuenta.id, new Date(proxima)), true);
  });
test('despachos concurrentes publican una revisión auditada', async () => {
  const p = await iniciar('dueno', 'negocio');
  await cliente.query(
    "UPDATE nucleo_jobs.revision_inventario SET revisar_desde='2026-01-01' WHERE empresa_id=$1",
    [p.cuenta.id],
  );
  const s = servicio(),
    reloj = new Date('2026-12-01T18:00:00Z'),
    r = await Promise.all(Array.from({ length: 6 }, () => s.publicar(p.cuenta.id, reloj)));
  assert.equal(r.filter(Boolean).length, 1);
  const jobs = await cliente.query(
    "SELECT data FROM nucleo_jobs.job WHERE name='inventario_verificar' AND data->>'empresa_id'=$1",
    [p.cuenta.id],
  );
  assert.deepEqual(jobs.rows, [{ data: { empresa_id: p.cuenta.id } }]);
  const a = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT usuario_id,creado_por FROM bitacora_auditoria WHERE entidad_tipo='inventario_programacion'",
    ),
  );
  assert.deepEqual(a.rows, [{ usuario_id: null, creado_por: null }]);
});
test('publicación y marca se revierten si falla la auditoría', async () => {
  const p = await iniciar('dueno', 'negocio'),
    antes = await marca(p.cuenta.id),
    real = app.get(PrismaService),
    extendido = real.cliente.$extends({
      query: {
        bitacoraAuditoria: {
          create: async () => {
            throw new Error('Fallo sintético.');
          },
        },
      },
    }),
    proveedor = Object.create(real);
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  const s = new DespacharInventarioService(proveedor, app.get(ColaJobsService)),
    reloj = new Date('2026-12-01T18:00:00Z');
  await assert.rejects(s.publicar(p.cuenta.id, reloj), /Fallo sintético/);
  assert.deepEqual((await marca(p.cuenta.id)).rows, antes.rows);
  assert.equal(
    (
      await cliente.query(
        "SELECT id FROM nucleo_jobs.job WHERE name='inventario_verificar' AND data->>'empresa_id'=$1",
        [p.cuenta.id],
      )
    ).rowCount,
    0,
  );
  assert.equal(await servicio().publicar(p.cuenta.id, reloj), true);
});
test('suspender difiere la revisión y reactivar la despierta; reloj inválido se rechaza', async () => {
  const p = await iniciar('dueno', 'negocio'),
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
  await assert.rejects(s.despachar(new Date('inválida')), /reloj/);
});
test(
  'worker real consume el trabajo y registra evidencia sin reparar',
  { timeout: 20000 },
  async () => {
    const p = await iniciar('dueno', 'negocio'),
      s = await productosStock(p, 1, '0.000', '1.001'),
      colas = app.get(ColaJobsService);
    await enEmpresa(p.cuenta.id, () =>
      cliente.query('UPDATE existencia SET cantidad=0.123 WHERE empresa_id=$1', [p.cuenta.id]),
    );
    const despachador = servicio();
    despachador.despachar = async () => 0;
    const worker = new InventarioWorker(
      colas,
      despachador,
      new VerificarInventarioService(app.get(PrismaService)),
    );
    await worker.onModuleInit();
    try {
      const cola = await colas.obtener(),
        id = await cola.send(
          'inventario_verificar',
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
        cliente.query('SELECT producto_id,esperado FROM nucleo_jobs.diferencia_inventario'),
      );
      assert.deepEqual(e.rows, [
        {
          producto_id: s.ids[0],
          esperado: { cantidad: '1.001', presente: true, eliminada: false },
        },
      ]);
      const cantidad = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(cantidad.rows[0].cantidad, '0.123');
    } finally {
      await worker.onModuleDestroy();
    }
  },
);
