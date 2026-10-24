import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { setTimeout as esperar } from 'node:timers/promises';
import pg from 'pg';
import { pagoDetalleSchema } from '../packages/shared/dist/index.js';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, pedir } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/cobranza/verificar-saldos.service.js')} */
const { VerificarSaldosService } = req('./dist/cobranza/verificar-saldos.service.js');
const servicio = () => new VerificarSaldosService(app.get(PrismaService));
/** @param {string} empresa @param {string} pago */
async function forzarDiferenciaPago(empresa, pago) {
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
  url.pathname = '/nucleo_test';
  const db = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    assert.equal(
      (await db.query('SELECT current_database() nombre')).rows[0].nombre,
      'nucleo_test',
    );
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.empresa_id',$1,true)", [empresa]);
    // Solo en nucleo_test, bajo bloqueo transaccional del migrador y con referencias sintéticas.
    // Si algo falla, ROLLBACK restaura el trigger: nunca queda deshabilitado al confirmar.
    await db.query('ALTER TABLE public.pago DISABLE TRIGGER aplicaciones_pago_coherentes');
    assert.equal(
      (
        await db.query(
          "UPDATE pago SET monto_aplicado=0.01 WHERE empresa_id=$1 AND id=$2 AND estado='aplicado'",
          [empresa, pago],
        )
      ).rowCount,
      1,
    );
    await db.query('ALTER TABLE public.pago ENABLE TRIGGER aplicaciones_pago_coherentes');
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    await db.end();
  }
}

test('diferencias forzadas de pago, nota y cliente se detectan por separado sin reparar ni duplicar', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '10.01');
  const r = await pagar(
    p,
    entrada(c, { monto: '2.01', aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '1.01' }] }),
  );
  assert.equal(r.status, 201);
  const pago = pagoDetalleSchema.parse(await r.json()).pago;
  await forzarDiferenciaPago(p.cuenta.id, pago.id);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query('UPDATE nota_venta SET total_pagado=0.01,saldo=10.00 WHERE id=$1', [n.id]);
    await cliente.query('UPDATE cliente SET saldo_cache=0.03 WHERE id=$1', [c]);
  });
  const antes = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT monto_aplicado,version FROM pago WHERE id=$1', [pago.id]),
  );
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 3);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
  const e = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      'SELECT entidad_tipo,esperado FROM nucleo_jobs.diferencia_saldo ORDER BY entidad_tipo',
    ),
  );
  assert.deepEqual(e.rows, [
    { entidad_tipo: 'cliente', esperado: { saldo_cache: '8.00' } },
    { entidad_tipo: 'nota_venta', esperado: { saldo: '9.00', total_pagado: '1.01' } },
    { entidad_tipo: 'pago', esperado: { monto_aplicado: '1.01' } },
  ]);
  assert.deepEqual(
    (
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT monto_aplicado,version FROM pago WHERE id=$1', [pago.id]),
      )
    ).rows,
    antes.rows,
  );
  assert.equal(
    (
      await cliente.query(
        "SELECT tgenabled FROM pg_trigger WHERE tgrelid='pago'::regclass AND tgname='aplicaciones_pago_coherentes'",
      )
    ).rows[0].tgenabled,
    'O',
  );
});

test('tres lotes y un reinicio revisan 205 clientes sin omitir ni duplicar evidencia', async () => {
  const p = await iniciar();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,saldo_cache) SELECT $1,'persona','Cliente sintético '||g,0.01 FROM generate_series(1,205) g",
      [p.cuenta.id],
    ),
  );
  const s = servicio(),
    primero = await s.procesar({ empresa_id: p.cuenta.id });
  assert.equal(primero.clientes, 100);
  assert.ok(primero.cursor);
  assert.equal((await s.procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
  const segundo = await s.procesar({ empresa_id: p.cuenta.id, cursor: primero.cursor });
  assert.equal(segundo.clientes, 100);
  assert.ok(segundo.cursor);
  const tercero = await s.procesar({ empresa_id: p.cuenta.id, cursor: segundo.cursor });
  assert.deepEqual(tercero, { clientes: 5, diferencias: 5, cursor: null });
  const datos = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM nucleo_jobs.diferencia_saldo) diferencias,(SELECT count(*)::int FROM bitacora_auditoria WHERE entidad_tipo='saldo_diferencia') auditorias,(SELECT count(*)::int FROM cliente WHERE version=1 AND saldo_cache=0.01) conservados",
    ),
  );
  assert.deepEqual(datos.rows, [{ diferencias: 205, auditorias: 205, conservados: 205 }]);
});

test('cancelar un pago conserva aplicaciones históricas sin producir falsas diferencias', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '10.01');
  const r = await pagar(
    p,
    entrada(c, { monto: '3.03', aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '1.01' }] }),
  );
  assert.equal(r.status, 201);
  const pago = pagoDetalleSchema.parse(await r.json()).pago;
  const cancelado = await pedir('POST', `pagos/${pago.id}/cancelar`, p.token, {
    version: pago.version,
    motivo_cancelacion: 'Devolución sintética',
  });
  assert.equal(cancelado.status, 200);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
  const historicas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT count(*)::int total FROM pago_aplicacion'),
  );
  assert.equal(historicas.rows[0].total, 1);
});

test('el mantenimiento incluye clientes bloqueados y eliminados aunque el plan sea de consulta', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      'UPDATE cliente SET saldo_cache=-0.01,bloqueado_en=now(),eliminado_en=now() WHERE id=$1',
      [c],
    );
    await cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [
      p.cuenta.id,
    ]);
  });
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 1);
});

test('un cobro espera la lectura consistente y ambos terminan sin diferencias falsas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '10.01'),
    real = app.get(PrismaService);
  /** @type {()=>void} */ let liberar = () => {};
  /** @type {()=>void} */ let entrar = () => {};
  const espera = new Promise((resolve) => {
    liberar = () => resolve(undefined);
  });
  const dentro = new Promise((resolve) => {
    entrar = () => resolve(undefined);
  });
  const extendido = real.cliente.$extends({
    query: {
      cliente: {
        findMany: async ({ args, query }) => {
          entrar();
          await espera;
          return query(args);
        },
      },
    },
  });
  const proveedor = Object.create(real);
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  const verificacion = new VerificarSaldosService(proveedor).procesar({ empresa_id: p.cuenta.id });
  await dentro;
  let terminado = false;
  const cobro = pagar(
    p,
    entrada(c, { monto: '2.01', aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '1.01' }] }),
  ).then((r) => {
    terminado = true;
    return r;
  });
  try {
    await esperar(100);
    assert.equal(terminado, false);
  } finally {
    liberar();
  }
  assert.equal((await verificacion).diferencias, 0);
  assert.equal((await cobro).status, 201);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
});

test('los agregados mayores al campo de caché conservan centavos y no producen diferencias', async () => {
  const p = await iniciar(),
    c = await padre(p),
    maximo = '999999999999.99';
  assert.equal((await pagar(p, entrada(c, { monto: maximo }))).status, 201);
  await nota(p, c, maximo);
  await nota(p, c, maximo);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT saldo_cache::text FROM cliente WHERE id=$1', [c]),
  );
  assert.equal(filas.rows[0].saldo_cache, maximo);
});
