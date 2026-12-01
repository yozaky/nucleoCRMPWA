import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';
import { app, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = requireApi('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/demo/sembrar-demo.js')} */
const { sembrarDemo, sembrarDemoEnTransaccion } = requireApi('./dist/demo/sembrar-demo.js');

test('el comando de siembra rechaza la base de pruebas', async () => {
  await assert.rejects(sembrarDemo(app, 'demo@example.test', true), /requiere la base nucleo_dev/);
});

test('la demo conserva la cuenta, repite el mismo negocio y cuadra existencias y cobros', async () => {
  const cuenta = await cuentaVerificada();
  const negocioOriginal = await empresaDelCorreo(cuenta.correo);
  assert.ok(negocioOriginal);
  const prisma = app.get(PrismaService).cliente;
  const terminar = new Error('Revertir la demostración de integración.');
  const correoOtro = `demo-${crearId()}@example.test`;
  await assert.rejects(
    prisma.$transaction(
      async (db) => {
        const antes = await db.usuario.findUniqueOrThrow({ where: { correo: cuenta.correo } });
        const demo = await sembrarDemoEnTransaccion(app, db, cuenta.correo, false);
        assert.ok(demo.nueva);
        assert.equal(demo.clave, undefined);
        assert.notEqual(demo.id, negocioOriginal.id);
        assert.deepEqual(await db.usuario.findUnique({ where: { correo: cuenta.correo } }), antes);
        assert.ok(Number(demo.panel.ventas?.mes_actual) > 0);
        assert.ok(Number(demo.panel.ventas?.mes_anterior) > 0);
        assert.ok(Number(demo.panel.cobranza?.vencida) > 0);
        assert.ok(Number(demo.panel.tareas?.hoy) > 0);
        assert.equal(demo.panel.inventario?.bajo_minimo, 7);

        const empresa_id = demo.id;
        assert.equal(await db.cliente.count({ where: { empresa_id } }), 50);
        assert.equal(await db.producto.count({ where: { empresa_id } }), 80);
        assert.equal(await db.membresia.count({ where: { empresa_id } }), 4);
        assert.equal(await db.recordatorioCobro.count({ where: { empresa_id } }), 2);
        assert.equal(await db.notificacion.count({ where: { empresa_id } }), 2);
        assert.equal(await db.solicitudArco.count({ where: { empresa_id } }), 1);
        assert.equal(
          await db.notaVenta.count({
            where: {
              empresa_id,
              pedido_id: { not: null },
              cotizacion_id: { not: null },
              estatus_cobro: 'pagada',
            },
          }),
          1,
        );
        const [reglas] =
          /** @type {Array<{inventario: boolean; notas: boolean; saldos: boolean}>} */ (
            await db.$queryRaw`
          SELECT
            NOT EXISTS (
              SELECT 1 FROM existencia e WHERE e.cantidad <> (
                SELECT COALESCE(sum(m.cantidad), 0) FROM movimiento_inventario m
                WHERE m.empresa_id=e.empresa_id AND m.almacen_id=e.almacen_id AND m.producto_id=e.producto_id
              )
            ) AS inventario,
            NOT EXISTS (
              SELECT 1 FROM nota_venta n WHERE n.total <> (
                SELECT COALESCE(sum(p.total_partida), 0) FROM nota_venta_partida p
                WHERE p.empresa_id=n.empresa_id AND p.nota_venta_id=n.id
              ) OR (n.estado='emitida' AND n.saldo <> n.total - n.total_pagado)
            ) AS notas,
            NOT EXISTS (
              SELECT 1 FROM cliente c WHERE c.saldo_cache <> (
                SELECT COALESCE(sum(n.saldo), 0) FROM nota_venta n
                WHERE n.empresa_id=c.empresa_id AND n.cliente_id=c.id AND n.estado='emitida'
              ) + (
                SELECT COALESCE(sum(p.monto_aplicado - p.monto), 0) FROM pago p
                WHERE p.empresa_id=c.empresa_id AND p.cliente_id=c.id AND p.estado='aplicado'
              )
            ) AS saldos`
          );
        assert.deepEqual(reglas, { inventario: true, notas: true, saldos: true });

        const repetida = await sembrarDemoEnTransaccion(
          app,
          db,
          cuenta.correo.toUpperCase(),
          false,
        );
        assert.equal(repetida.nueva, false);
        assert.equal(repetida.id, demo.id);
        assert.equal(await db.cliente.count({ where: { empresa_id } }), 50);

        const otra = await sembrarDemoEnTransaccion(app, db, correoOtro, true);
        assert.ok(otra.nueva && otra.clave);
        assert.notEqual(otra.id, demo.id);
        assert.equal(await db.cliente.count({ where: { empresa_id } }), 0);
        assert.equal(await db.cliente.count({ where: { empresa_id: otra.id } }), 50);
        await db.$queryRaw`SELECT set_config('app.empresa_id', ${negocioOriginal.id}, true)`;
        assert.equal(await db.cliente.count({ where: { empresa_id: negocioOriginal.id } }), 0);
        throw terminar;
      },
      { timeout: 120_000 },
    ),
    (error) => error === terminar,
  );
  assert.equal(await prisma.usuario.count({ where: { correo: correoOtro } }), 0);
});
