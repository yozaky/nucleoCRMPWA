import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pagoCopiaSyncSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, descargar } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
import { sembrarRecibos } from './pagos-descarga-fixture.mjs';
test('bootstrap pagina recibos completos sin secretos ni datos de otra empresa', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c);
  const pago = await pagar(
    p,
    entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
  );
  assert.equal(pago.status, 201);
  const original = await pago.json();
  await sembrarRecibos(p, c, { cantidad: 51 });
  const otra = await iniciar(),
    otroCliente = await padre(otra);
  await sembrarRecibos(otra, otroCliente);
  const d = await descargar(p.token, 'bootstrap', null, 20),
    filas = d.cambios.filter((x) => x.entidad === 'pago');
  assert.equal(filas.length, 52);
  assert.ok(d.entidades.includes('pago'));
  for (const f of filas) {
    const copia = pagoCopiaSyncSchema.parse(f.datos);
    assert.equal(copia.empresa_id, p.cuenta.id);
    assert.equal(copia.version, f.version);
    assert.equal(copia.id, f.id);
  }
  const copia = pagoCopiaSyncSchema.parse(filas.find((f) => f.id === original.pago.id)?.datos);
  assert.deepEqual(copia.aplicaciones, original.aplicaciones);
  assert.equal(copia.monto_aplicado, '40.01');
  assert.ok(!JSON.stringify(filas).includes('clave_idempotencia'));
  assert.ok(!JSON.stringify(filas).includes('solicitud_hash'));
});
test('bootstrap aplica el alcance del vendedor, el cupo de clientes y el plan', async () => {
  const p = await iniciar('vendedor'),
    propio = await padre(p),
    ajeno = await padre(p, false);
  const [visible] = await sembrarRecibos(p, propio);
  await sembrarRecibos(p, propio, { autor: null });
  await sembrarRecibos(p, ajeno);
  let d = await descargar(p.token);
  assert.deepEqual(
    d.cambios.filter((f) => f.entidad === 'pago').map((f) => f.id),
    [visible],
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'limite','clientes',0,'Cupo sintético' FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  d = await descargar(p.token);
  assert.equal(d.cambios.filter((f) => f.entidad === 'pago').length, 0);
  const gratis = await iniciar('dueno', 'gratis');
  assert.ok(!(await descargar(gratis.token)).entidades.includes('pago'));
});
test('Caja y Contador reciben copias mínimas de pagos sin datos privados del cliente', async () => {
  for (const rol of /** @type {const} */ (['caja_almacen', 'contador'])) {
    const p = await iniciar(rol, 'negocio'),
      c = await padre(p);
    await sembrarRecibos(p, c);
    const f = (await descargar(p.token)).cambios.filter((f) => f.entidad === 'pago');
    assert.equal(f.length, 1);
    const d = pagoCopiaSyncSchema.parse(f[0]?.datos);
    assert.equal(d.cliente_nombre, 'Cliente sintético CRM');
    assert.ok(!('correo' in d));
    assert.ok(!('saldo_cache' in d));
  }
});
test('bootstrap conserva saldo a favor antiguo y retira recibos cerrados fuera de noventa días', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const [abierto] = await sembrarRecibos(p, c, { dias: 120 }),
    [limite] = await sembrarRecibos(p, c, { dias: 90 }),
    [antiguo] = await sembrarRecibos(p, c, { dias: 91 });
  for (const id of [limite, antiguo])
    assert.equal(
      (
        await pedir('POST', `pagos/${id}/cancelar`, p.token, {
          version: 1,
          motivo_cancelacion: 'Cancelación sintética',
        })
      ).status,
      200,
    );
  const ids = (await descargar(p.token)).cambios
    .filter((f) => f.entidad === 'pago')
    .map((f) => f.id);
  assert.deepEqual(new Set(ids), new Set([abierto, limite]));
});
