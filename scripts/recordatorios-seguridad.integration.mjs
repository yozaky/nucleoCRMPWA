import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
import { pagar, entrada } from './pagos-fixture.mjs';
import { preparar, generar, reloj } from './recordatorios-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/prisma.js')} */
const { PrismaService } = req('./dist/common/prisma.js');
/** @type {typeof import('../apps/api/src/planes/derechos.service.js')} */
const { DerechosService } = req('./dist/planes/derechos.service.js');
/** @type {typeof import('../apps/api/src/cobranza/generar-recordatorios.service.js')} */
const { GenerarRecordatoriosService } = req('./dist/cobranza/generar-recordatorios.service.js');
test('cinco generadores concurrentes producen un recordatorio y una notificación', async () => {
  const { p } = await preparar();
  const resultados = await Promise.all(Array.from({ length: 5 }, () => generar(p)));
  assert.equal(
    resultados.reduce((s, r) => s + r.creadas, 0),
    1,
  );
  assert.equal((await generar(p)).creadas, 0);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM recordatorio_cobro')).rowCount, 1);
    assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 1);
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='recordatorio_cobro'",
        )
      ).rowCount,
      1,
    );
  });
});
test('oposición, bloqueo, anonimización, baja y pago completo omiten recordatorios', async () => {
  for (const cambio of [
    'acepta_contacto=false',
    'bloqueado_en=now()',
    'anonimizado_en=now()',
    'eliminado_en=now()',
  ]) {
    const { p, c } = await preparar();
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(`UPDATE cliente SET ${cambio} WHERE empresa_id=$1 AND id=$2`, [p.cuenta.id, c]),
    );
    assert.equal((await generar(p)).creadas, 0);
  }
  const { p, c, notas } = await preparar();
  assert.ok(notas[0]);
  const r = await pagar(
    p,
    entrada(c, {
      monto: '100.01',
      aplicaciones: [{ nota_venta_id: notas[0].id, monto_aplicado: '100.01' }],
    }),
  );
  assert.equal(r.status, 201);
  assert.equal((await generar(p)).creadas, 0);
});
test('plan, suscripción, empresa y plantilla vigentes controlan la generación', async () => {
  for (const cambio of [
    "UPDATE suscripcion SET plan_id=(SELECT id FROM plan WHERE clave='gratis') WHERE empresa_id=$1",
    "UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1",
    "UPDATE empresa SET estado='suspendida' WHERE id=$1",
    "UPDATE plantilla_mensaje SET activa=false WHERE empresa_id=$1 AND clave='cobro'",
  ]) {
    const { p } = await preparar();
    await enEmpresa(p.cuenta.id, () => cliente.query(cambio, [p.cuenta.id]));
    assert.equal((await generar(p)).creadas, 0);
  }
});
test('destina al vendedor habilitado o a caja y excluye al contador y vendedor sin permiso', async () => {
  for (const [rol, puede, esperadas] of /** @type {const} */ ([
    ['vendedor', true, 1],
    ['vendedor', false, 0],
    ['caja_almacen', false, 1],
    ['contador', false, 0],
  ])) {
    const { p } = await preparar();
    await enEmpresa(p.cuenta.id, () =>
      cliente.query(
        'UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE clave=$2 AND empresa_id IS NULL),puede_cobrar=$3 WHERE empresa_id=$1',
        [p.cuenta.id, rol, puede],
      ),
    );
    assert.equal((await generar(p)).creadas, esperadas);
  }
});
test('un fallo de notificación revierte recordatorio y permite repetir sin afectar otra empresa', async () => {
  const { p } = await preparar(),
    otro = await preparar(),
    real = app.get(PrismaService);
  const extendido = real.cliente.$extends({
    query: {
      notificacion: {
        create: async () => {
          throw new Error('Fallo sintético de notificación.');
        },
      },
    },
  });
  /** @type {InstanceType<typeof PrismaService>} */
  const proveedor = Object.create(real);
  Object.defineProperty(proveedor, 'cliente', { value: extendido });
  const s = new GenerarRecordatoriosService(proveedor, app.get(DerechosService));
  await assert.rejects(
    s.procesar({ empresa_id: p.cuenta.id, fecha: '2026-10-25' }, reloj),
    /Fallo sintético/,
  );
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM recordatorio_cobro')).rowCount, 0);
    assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 0);
  });
  assert.equal((await generar(p)).creadas, 1);
  await enEmpresa(otro.p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM recordatorio_cobro')).rowCount, 0);
  });
});
