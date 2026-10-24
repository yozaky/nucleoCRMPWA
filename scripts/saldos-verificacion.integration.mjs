import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { crearId } from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/cobranza/verificar-saldos.service.js')} */
const { VerificarSaldosService } = req('./dist/cobranza/verificar-saldos.service.js');
const servicio = () => new VerificarSaldosService(app.get(PrismaService));
/** @param {string} empresa */
const evidencias = (empresa) =>
  enEmpresa(empresa, () =>
    cliente.query(
      'SELECT entidad_tipo,entidad_id,observado,esperado FROM nucleo_jobs.diferencia_saldo WHERE empresa_id=$1 ORDER BY entidad_tipo',
      [empresa],
    ),
  );

test('centavos, abonos y saldo a favor correctos no generan diferencias ni cambian versiones', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '10.01');
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, {
          monto: '12.03',
          aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '10.01' }],
        }),
      )
    ).status,
    201,
  );
  const antes = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT version,saldo_cache FROM cliente WHERE id=$1', [c]),
  );
  const s = servicio();
  assert.deepEqual(await s.procesar({ empresa_id: p.cuenta.id }), {
    clientes: 1,
    diferencias: 0,
    cursor: null,
  });
  assert.equal((await evidencias(p.cuenta.id)).rowCount, 0);
  assert.deepEqual(
    (
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT version,saldo_cache FROM cliente WHERE id=$1', [c]),
      )
    ).rows,
    antes.rows,
  );
});

test('detecta cachés de nota y cliente desde el libro y evita avisos repetidos concurrentes', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c, '10.01');
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, {
          monto: '2.01',
          aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '1.01' }],
        }),
      )
    ).status,
    201,
  );
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query('UPDATE nota_venta SET saldo=10.00,total_pagado=0.01 WHERE id=$1', [n.id]);
    await cliente.query('UPDATE cliente SET saldo_cache=0.03 WHERE id=$1', [c]);
  });
  const resultados = await Promise.all(
    Array.from({ length: 4 }, () => servicio().procesar({ empresa_id: p.cuenta.id })),
  );
  assert.equal(
    resultados.reduce((s, r) => s + r.diferencias, 0),
    2,
  );
  const e = await evidencias(p.cuenta.id);
  assert.deepEqual(e.rows, [
    {
      entidad_tipo: 'cliente',
      entidad_id: c,
      observado: { saldo_cache: '0.03' },
      esperado: { saldo_cache: '8.00' },
    },
    {
      entidad_tipo: 'nota_venta',
      entidad_id: n.id,
      observado: { saldo: '10.00', total_pagado: '0.01' },
      esperado: { saldo: '9.00', total_pagado: '1.01' },
    },
  ]);
  const audit = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT usuario_id,creado_por FROM bitacora_auditoria WHERE entidad_tipo='saldo_diferencia'",
    ),
  );
  assert.deepEqual(audit.rows, [
    { usuario_id: null, creado_por: null },
    { usuario_id: null, creado_por: null },
  ]);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 0);
});

test('trabajo estricto, empresas ajenas y suspendidas no filtran ni mezclan saldos', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    c = await padre(b);
  await enEmpresa(b.cuenta.id, () =>
    cliente.query('UPDATE cliente SET saldo_cache=1 WHERE id=$1', [c]),
  );
  const s = servicio();
  assert.equal(
    (await s.procesar({ empresa_id: a.cuenta.id, usuario_id: b.cuenta.usuario_id })).clientes,
    0,
  );
  assert.equal((await s.procesar({ empresa_id: a.cuenta.id })).diferencias, 0);
  assert.equal((await evidencias(b.cuenta.id)).rowCount, 0);
  await enEmpresa(b.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [b.cuenta.id]),
  );
  assert.equal((await s.procesar({ empresa_id: b.cuenta.id })).clientes, 0);
  assert.equal((await s.procesar({ empresa_id: crearId() })).clientes, 0);
});

test('un fallo de auditoría revierte también la evidencia y permite reintentar', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET saldo_cache=0.01 WHERE id=$1', [c]),
  );
  const real = app.get(PrismaService);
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
  await assert.rejects(
    new VerificarSaldosService(proveedor).procesar({ empresa_id: p.cuenta.id }),
    /Fallo sintético/,
  );
  assert.equal((await evidencias(p.cuenta.id)).rowCount, 0);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 1);
});
