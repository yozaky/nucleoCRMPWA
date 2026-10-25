import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { crearId } from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/inventario/verificar-inventario.service.js')} */
const { VerificarInventarioService } = req('./dist/inventario/verificar-inventario.service.js');
const servicio = () => new VerificarInventarioService(app.get(PrismaService));
/** @param {string} empresa */
const evidencias = (empresa) =>
  enEmpresa(empresa, () =>
    cliente.query(
      'SELECT producto_id,almacen_id,observado,esperado FROM nucleo_jobs.diferencia_inventario WHERE empresa_id=$1 ORDER BY producto_id',
      [empresa],
    ),
  );
test('un libro correcto no cambia existencias, movimientos ni versiones', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p, 1, '1.000', '1.001');
  assert.equal(
    (
      await moverStock(p, 'entradas', {
        almacen_id: s.almacen_id,
        producto_id: s.ids[0],
        cantidad: '0.001',
        motivo: 'Entrada para verificar',
      })
    ).status,
    201,
  );
  const leer = () =>
      enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT cantidad::text,version FROM existencia WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      ),
    antes = await leer();
  assert.deepEqual(await servicio().procesar({ empresa_id: p.cuenta.id }), {
    productos: 1,
    diferencias: 0,
    cursor: null,
  });
  assert.deepEqual((await leer()).rows, antes.rows);
  assert.equal((await evidencias(p.cuenta.id)).rowCount, 0);
});
test('detecta diferencia exacta, deduplica concurrentemente y no repara la caché', async () => {
  const p = await iniciar('dueno', 'negocio');
  await productosStock(p, 1, '1.000', '1.001');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE existencia SET cantidad=0.123 WHERE empresa_id=$1', [p.cuenta.id]),
  );
  const r = await Promise.all(
    Array.from({ length: 4 }, () => servicio().procesar({ empresa_id: p.cuenta.id.toUpperCase() })),
  );
  assert.equal(
    r.reduce((n, x) => n + x.diferencias, 0),
    1,
  );
  const e = await evidencias(p.cuenta.id);
  assert.equal(e.rowCount, 1);
  assert.deepEqual(e.rows[0].observado, { cantidad: '0.123', presente: true, eliminada: false });
  assert.deepEqual(e.rows[0].esperado, { cantidad: '1.001', presente: true, eliminada: false });
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT e.cantidad::text,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='inventario_diferencia' AND usuario_id IS NULL AND creado_por IS NULL) avisos FROM existencia e WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  assert.equal(d.rows[0].cantidad, '0.123');
  assert.equal(d.rows[0].avisos, 1);
});
test('faltantes, caché sin libro y baja lógica se registran sin escribir inventario', async () => {
  const p = await iniciar('dueno', 'negocio'),
    a = await productosStock(p),
    b = await productosStock(p),
    c = await productosStock(p, 1, '0.000', '1.000');
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query(
      "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,motivo,clave_idempotencia,ocurrio_en) VALUES($1,$2,$3::uuid,'entrada',1.001,'Fila sintética faltante',$3::text,now())",
      [p.cuenta.id, a.almacen_id, a.ids[0]],
    );
    await cliente.query(
      'INSERT INTO existencia(empresa_id,almacen_id,producto_id,cantidad) VALUES($1,$2,$3,2.001)',
      [p.cuenta.id, b.almacen_id, b.ids[0]],
    );
    await cliente.query(
      'UPDATE existencia SET eliminado_en=now() WHERE empresa_id=$1 AND producto_id=$2',
      [p.cuenta.id, c.ids[0]],
    );
  });
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 3);
  const e = await evidencias(p.cuenta.id);
  assert.equal(e.rows.find((r) => r.producto_id === a.ids[0]).observado.presente, false);
  assert.equal(e.rows.find((r) => r.producto_id === b.ids[0]).esperado.cantidad, '0.000');
  assert.equal(e.rows.find((r) => r.producto_id === c.ids[0]).observado.eliminada, true);
});
test('paginación de cien productos y trabajo estricto, aislado y suspendido', async () => {
  const p = await iniciar('dueno', 'negocio');
  await productosStock(p, 101);
  const s = servicio(),
    a = await s.procesar({ empresa_id: p.cuenta.id });
  assert.equal(a.productos, 100);
  assert.ok(a.cursor);
  const b = await s.procesar({ empresa_id: p.cuenta.id, cursor: a.cursor });
  assert.deepEqual(b, { productos: 1, diferencias: 0, cursor: null });
  const otro = await iniciar('dueno', 'negocio');
  await productosStock(otro, 1, '0.000', '1.000');
  await enEmpresa(otro.cuenta.id, () =>
    cliente.query('UPDATE existencia SET cantidad=2 WHERE empresa_id=$1', [otro.cuenta.id]),
  );
  assert.equal(
    (await s.procesar({ empresa_id: p.cuenta.id, usuario_id: otro.cuenta.usuario_id })).productos,
    0,
  );
  assert.equal((await evidencias(otro.cuenta.id)).rowCount, 0);
  await enEmpresa(otro.cuenta.id, () =>
    cliente.query("UPDATE empresa SET estado='suspendida' WHERE id=$1", [otro.cuenta.id]),
  );
  assert.equal((await s.procesar({ empresa_id: otro.cuenta.id })).productos, 0);
  assert.equal((await s.procesar({ empresa_id: crearId() })).productos, 0);
});
test('un fallo de auditoría revierte la evidencia y permite reintentar', async () => {
  const p = await iniciar('dueno', 'negocio');
  await productosStock(p, 1, '0.000', '1.000');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE existencia SET cantidad=2 WHERE empresa_id=$1', [p.cuenta.id]),
  );
  const real = app.get(PrismaService),
    extendido = real.cliente.$extends({
      query: {
        bitacoraAuditoria: {
          create: async () => {
            throw new Error('Fallo sintético de auditoría.');
          },
        },
      },
    }),
    proveedor = Object.create(real);
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  await assert.rejects(
    new VerificarInventarioService(proveedor).procesar({ empresa_id: p.cuenta.id }),
    /Fallo sintético/,
  );
  assert.equal((await evidencias(p.cuenta.id)).rowCount, 0);
  assert.equal((await servicio().procesar({ empresa_id: p.cuenta.id })).diferencias, 1);
});
