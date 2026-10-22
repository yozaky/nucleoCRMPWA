import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const req = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/cotizaciones/vencer-cotizaciones.service.js')} */
const { VencerCotizacionesService } = req('./dist/cotizaciones/vencer-cotizaciones.service.js');

/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string|null} vigencia */
async function enviada(p, vigencia) {
  const clienteId = await padre(p);
  const id = randomUUID();
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      `INSERT INTO cotizacion(id,empresa_id,cliente_id,folio,fecha_emision,vigencia_hasta)
      VALUES($1,$2,$3,$4,'2026-01-01',$5)`,
      [id, p.cuenta.id, clienteId, `COT-${id}`, vigencia],
    );
    await cliente.query(
      "UPDATE cotizacion SET estado='enviada', enviada_en=now() WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, id],
    );
  });
  return id;
}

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
