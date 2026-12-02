import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pagoCopiaSyncSchema } from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, descargar } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
import { sembrarRecibos } from './pagos-descarga-fixture.mjs';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = requireApi('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/sync/pago-lectura-sync.service.js')} */
const { PagoLecturaSyncService } = requireApi('./dist/sync/pago-lectura-sync.service.js');
/** @type {typeof import('../apps/api/src/auth/autorizacion.service.js')} */
const { AutorizacionService } = requireApi('./dist/auth/autorizacion.service.js');
/** @type {typeof import('../apps/api/src/planes/derechos.service.js')} */
const { DerechosService } = requireApi('./dist/planes/derechos.service.js');
test('pull propaga cancelación y conserva aplicaciones históricas exactas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c);
  const r = await pagar(
    p,
    entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
  );
  assert.equal(r.status, 201);
  const original = await r.json();
  const base = await descargar(p.token);
  assert.equal(
    (
      await pedir('POST', `pagos/${original.pago.id}/cancelar`, p.token, {
        version: 1,
        motivo_cancelacion: 'Corrección sintética',
      })
    ).status,
    200,
  );
  const delta = await descargar(p.token, 'pull', base.cursor, 2);
  const f = delta.cambios.find((f) => f.entidad === 'pago' && f.id === original.pago.id);
  const d = pagoCopiaSyncSchema.parse(f?.datos);
  assert.equal(d.estado, 'cancelado');
  assert.equal(d.monto_aplicado, '0.00');
  assert.equal(d.sin_aplicar, '0.00');
  assert.deepEqual(d.aplicaciones, original.aplicaciones);
  assert.equal(d.version, 2);
  assert.match(f?.marca ?? '', /\.\d{6}Z$/);
});
test('pull publica nombre actual, retiro y restauración sin aumentar la versión del pago', async () => {
  const p = await iniciar(),
    c = await padre(p),
    [id] = await sembrarRecibos(p, c);
  const base = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET nombre='Nombre sintético corregido' WHERE id=$1", [c]),
  );
  const d = await descargar(p.token, 'pull', base.cursor);
  const fila = d.cambios.find((f) => f.entidad === 'pago' && f.id === id);
  assert.equal(pagoCopiaSyncSchema.parse(fila?.datos).cliente_nombre, 'Nombre sintético corregido');
  assert.equal(fila?.version, 1);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE id=$1', [c]),
  );
  const retiro = await descargar(p.token, 'pull', d.cursor);
  const baja = retiro.cambios.find((f) => f.entidad === 'pago' && f.id === id);
  assert.equal(baja?.accion, 'delete');
  assert.equal(baja.datos, null);
  assert.equal(baja.version, 1);
  assert.ok((baja.marca ?? '') > (fila?.marca ?? ''));
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=NULL WHERE id=$1', [c]),
  );
  const vuelta = await descargar(p.token, 'pull', retiro.cursor);
  const alta = vuelta.cambios.find((f) => f.entidad === 'pago' && f.id === id);
  assert.equal(alta?.accion, 'upsert');
  assert.ok((alta.marca ?? '') > (baja.marca ?? ''));
});
test('perder la propiedad del cliente invalida el checkpoint sin exponer recibos anteriores', async () => {
  const p = await iniciar('vendedor'),
    c = await padre(p);
  await sembrarRecibos(p, c);
  const base = await descargar(p.token);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [c]),
  );
  const r = await pedir('GET', 'sync/pull?cursor=' + encodeURIComponent(base.cursor), p.token);
  assert.equal(r.status, 409);
  assert.equal((await r.json()).code, 'ESTADO_INVALIDO');
  assert.equal((await descargar(p.token)).cambios.filter((f) => f.entidad === 'pago').length, 0);
});
test('la medianoche local retira un recibo cerrado aun sin otra escritura', async () => {
  const p = await iniciar(),
    c = await padre(p),
    [id] = await sembrarRecibos(p, c, { dias: 90 });
  assert.equal(
    (
      await pedir('POST', `pagos/${id}/cancelar`, p.token, {
        version: 1,
        motivo_cancelacion: 'Recibo sintético cerrado',
      })
    ).status,
    200,
  );
  assert.ok((await descargar(p.token)).cambios.some((f) => f.entidad === 'pago' && f.id === id));
  const ahora = new Date(),
    futuro = new Date(ahora.getTime() + 36 * 3600000);
  const filas = await app.get(TenantContext).ejecutar(
    {
      empresa_id: p.cuenta.id,
      usuario_id: p.cuenta.usuario_id,
      membresia_id: p.cuenta.membresia_id,
      rol: 'dueno',
    },
    async () => {
      const perfil = await app.get(AutorizacionService).perfil(),
        suscripcion = await app.get(DerechosService).consultar();
      return app.get(PagoLecturaSyncService).pagina(
        {
          bootstrap: false,
          desde: ahora.toISOString(),
          hasta: futuro.toISOString(),
          marca: null,
          id: null,
          limit: 50,
        },
        { perfil, suscripcion },
      );
    },
  );
  const retiro = filas.find((f) => f.cambio?.id === id);
  assert.equal(retiro?.cambio?.accion, 'delete');
  assert.equal(retiro.cambio.datos, null);
  assert.ok(retiro.marca > ahora.toISOString());
});
