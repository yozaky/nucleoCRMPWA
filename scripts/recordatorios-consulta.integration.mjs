import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordatoriosCobroListaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
import { preparar, generar } from './recordatorios-fixture.mjs';
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} [q] */
async function listar(p, q = 'fecha=2026-10-25') {
  const r = await pedir('GET', 'recordatorios-cobro?' + q, p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  return recordatoriosCobroListaSchema.parse(await r.json());
}
test('pagina recibos pendientes y prepara el mensaje con el saldo vigente', async () => {
  const { p, c, notas } = await preparar(['2026-10-25', '2026-10-22', '2026-10-18']);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET telefono='+525555555555' WHERE empresa_id=$1 AND id=$2", [
      p.cuenta.id,
      c,
    ]),
  );
  await generar(p);
  const uno = await listar(p, 'fecha=2026-10-25&limit=2');
  assert.equal(uno.datos.length, 2);
  assert.ok(uno.siguiente_cursor);
  const dos = await listar(p, 'fecha=2026-10-25&limit=2&cursor=' + uno.siguiente_cursor);
  assert.equal(dos.datos.length, 1);
  assert.equal(dos.siguiente_cursor, null);
  assert.ok(notas[0]);
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, { aplicaciones: [{ nota_venta_id: notas[0].id, monto_aplicado: '40.01' }] }),
      )
    ).status,
    201,
  );
  const actual = await listar(p),
    r = actual.datos.find((r) => r.nota_venta_id === notas[0]?.id);
  assert.ok(r);
  assert.equal(r.saldo, '60.00');
  assert.ok(r.mensaje_sugerido.includes('$60.00'));
  assert.ok(r.enlace_whatsapp?.startsWith('https://wa.me/525555555555'));
});
test('otra empresa no ve avisos y la oposición posterior los retira de la consulta', async () => {
  const { p, c } = await preparar();
  await generar(p);
  const otro = await iniciar();
  assert.equal((await listar(otro)).datos.length, 0);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET acepta_contacto=false WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal((await listar(p)).datos.length, 0);
  await error(
    await pedir('GET', 'recordatorios-cobro?empresa_id=' + otro.cuenta.id, p.token),
    400,
    'VALIDACION',
  );
});
test('vendedor ve solo sus clientes y el enlace requiere permiso actual de cobro', async () => {
  const p = await iniciar('vendedor'),
    a = await padre(p),
    b = await padre(p);
  await nota(p, a, '100.01', '2026-10-25');
  await nota(p, b, '100.01', '2026-10-25');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE membresia SET puede_cobrar=true WHERE empresa_id=$1', [p.cuenta.id]),
  );
  await generar(p);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query('UPDATE cliente SET responsable_id=NULL WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      b,
    ]);
    await cliente.query(
      "UPDATE cliente SET telefono='+525555555555' WHERE empresa_id=$1 AND id=$2",
      [p.cuenta.id, a],
    );
  });
  const r = await listar(p);
  assert.equal(r.datos.length, 1);
  assert.ok(r.datos[0]?.enlace_whatsapp);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE membresia SET puede_cobrar=false WHERE empresa_id=$1', [p.cuenta.id]),
  );
  assert.equal((await listar(p)).datos[0]?.enlace_whatsapp, null);
});
test('Caja consulta datos operativos y el plan Gratis no habilita recordatorios', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    c = await padre(p);
  await nota(p, c, '100.01', '2026-10-25');
  await generar(p);
  assert.equal((await listar(p)).datos.length, 1);
  const gratis = await iniciar('dueno', 'gratis');
  await error(
    await pedir('GET', 'recordatorios-cobro', gratis.token),
    403,
    'CAPACIDAD_NO_DISPONIBLE',
  );
});
