import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, cuentaVerificada, empresaDelCorreo } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const moduloPrisma = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/prisma.js')).href
);
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const moduloTenant = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/tenant-context.js')).href
);
/** @type {typeof import('../apps/api/src/planes/derechos.service.js')} */
const moduloDerechos = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/planes/derechos.service.js')).href
);
/** @type {typeof import('../apps/api/src/planes/limites.service.js')} */
const moduloLimites = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/planes/limites.service.js')).href
);

test('autenticación puede aplicar las mismas políticas dentro de su transacción sin inventar una sesión', async () => {
  const datosA = await cuentaVerificada();
  const datosB = await cuentaVerificada();
  const a = await empresaDelCorreo(datosA.correo);
  const b = await empresaDelCorreo(datosB.correo);
  assert.ok(a && b);
  const derechos = app.get(moduloDerechos.DerechosService);
  const limites = app.get(moduloLimites.LimitesService);
  const tenant = app.get(moduloTenant.TenantContext);
  assert.throws(() => tenant.db);
  await app.get(moduloPrisma.PrismaService).cliente.$transaction(
    async (db) => {
      await db.$queryRaw`SELECT set_config('app.empresa_id',${a.id},true)`;
      const antes = await db.$queryRaw`SELECT txid_current()::text AS id`;
      const vigentes = await derechos.enTransaccion(db, a.id);
      assert.equal(vigentes.plan.clave, 'gratis');
      let ejecuciones = 0;
      await assert.rejects(
        limites.enTransaccion(db, a.id, 'usuarios', 1n, async () => {
          ejecuciones++;
        }),
        { status: 403 },
      );
      assert.equal(ejecuciones, 0);
      await db.suscripcionAjuste.create({
        data: {
          empresa_id: a.id,
          suscripcion_id: vigentes.suscripcion.id,
          tipo: 'limite',
          clave: 'usuarios',
          valor: 2,
        },
        select: { id: true },
      });
      const rol = await db.rol.findFirstOrThrow({
        where: { empresa_id: null, clave: 'vendedor' },
        select: { id: true },
      });
      await limites.enTransaccion(db, a.id, 'usuarios', 1n, async () => {
        await db.membresia.create({
          data: {
            empresa_id: a.id,
            usuario_id: b.usuario_id,
            rol_id: rol.id,
            alcance_datos: 'propios',
          },
          select: { id: true },
        });
        const durante = await db.$queryRaw`SELECT txid_current()::text AS id`;
        assert.deepEqual(durante, antes);
      });
      assert.equal(await db.membresia.count(), 2);
      assert.throws(() => tenant.db);
    },
    { isolationLevel: 'ReadCommitted' },
  );
});

test('las políticas no cambian la empresa de la transacción ni aceptan una empresa ajena', async () => {
  const datosA = await cuentaVerificada();
  const datosB = await cuentaVerificada();
  const a = await empresaDelCorreo(datosA.correo);
  const b = await empresaDelCorreo(datosB.correo);
  assert.ok(a && b);
  const derechos = app.get(moduloDerechos.DerechosService);
  const limites = app.get(moduloLimites.LimitesService);
  await app.get(moduloPrisma.PrismaService).cliente.$transaction(
    async (db) => {
      await db.$queryRaw`SELECT set_config('app.empresa_id',${a.id},true)`;
      await assert.rejects(derechos.enTransaccion(db, b.id), { status: 409 });
      let ejecutado = false;
      await assert.rejects(
        limites.enTransaccion(db, b.id, 'usuarios', 1n, async () => {
          ejecutado = true;
        }),
        { status: 409 },
      );
      assert.equal(ejecutado, false);
      assert.equal(await db.membresia.count({ where: { empresa_id: b.id } }), 0);
      const contexto = /** @type {{empresa:string}[]} */ (
        await db.$queryRaw`SELECT current_setting('app.empresa_id') AS empresa`
      );
      assert.equal(contexto[0]?.empresa, a.id);
    },
    { isolationLevel: 'ReadCommitted' },
  );
});
