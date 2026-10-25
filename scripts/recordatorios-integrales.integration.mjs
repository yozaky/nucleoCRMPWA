import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordatoriosCobroListaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { enEmpresa, pedir } from './crm-fixture.mjs';
import { entrada, pagar } from './pagos-fixture.mjs';
import { preparar, generar, generador } from './recordatorios-fixture.mjs';

test('un trabajo encolado revalida la hora y la zona vigentes antes de generar', async () => {
  const a = await preparar();
  await enEmpresa(a.p.cuenta.id, () =>
    cliente.query("UPDATE config_cobranza SET hora_aviso='11:00:00' WHERE empresa_id=$1", [
      a.p.cuenta.id,
    ]),
  );
  assert.equal(
    (
      await generador().procesar(
        { empresa_id: a.p.cuenta.id, fecha: '2026-10-25' },
        new Date('2026-10-25T15:00:00Z'),
      )
    ).creadas,
    0,
  );
  assert.equal(
    (
      await generador().procesar(
        { empresa_id: a.p.cuenta.id, fecha: '2026-10-25' },
        new Date('2026-10-25T17:00:00Z'),
      )
    ).creadas,
    1,
  );
  const b = await preparar();
  await enEmpresa(b.p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET zona_horaria='America/Tijuana' WHERE id=$1", [b.p.cuenta.id]),
  );
  assert.equal(
    (
      await generador().procesar(
        { empresa_id: b.p.cuenta.id, fecha: '2026-10-25' },
        new Date('2026-10-25T15:00:00Z'),
      )
    ).creadas,
    0,
  );
  assert.equal(
    (
      await generador().procesar(
        { empresa_id: b.p.cuenta.id, fecha: '2026-10-25' },
        new Date('2026-10-25T16:00:00Z'),
      )
    ).creadas,
    1,
  );
});
test('cobranza, abonos y atención manual mantienen mensaje y deuda vigentes', async () => {
  const { p, c, notas } = await preparar();
  assert.ok(notas[0]);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE cliente SET telefono='+525555555555' WHERE empresa_id=$1 AND id=$2", [
      p.cuenta.id,
      c,
    ]),
  );
  assert.equal((await generar(p)).creadas, 1);
  const consultar = async () =>
    recordatoriosCobroListaSchema.parse(
      await (await pedir('GET', 'recordatorios-cobro?fecha=2026-10-25', p.token)).json(),
    );
  const primera = await consultar();
  assert.ok(primera.datos[0]);
  assert.equal(primera.datos[0].saldo, '100.01');
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, { aplicaciones: [{ nota_venta_id: notas[0].id, monto_aplicado: '40.01' }] }),
      )
    ).status,
    201,
  );
  const parcial = await consultar();
  assert.equal(parcial.datos[0]?.saldo, '60.00');
  assert.ok(parcial.datos[0]?.mensaje_sugerido.includes('$60.00'));
  assert.equal(
    (
      await pedir('POST', `recordatorios-cobro/${primera.datos[0].id}/marcar-enviado`, p.token, {
        version: 1,
      })
    ).status,
    200,
  );
  assert.equal((await consultar()).datos.length, 0);
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, {
          monto: '60.00',
          aplicaciones: [{ nota_venta_id: notas[0].id, monto_aplicado: '60.00' }],
        }),
      )
    ).status,
    201,
  );
  assert.equal((await generar(p)).creadas, 0);
  const enviados = recordatoriosCobroListaSchema.parse(
    await (
      await pedir('GET', 'recordatorios-cobro?fecha=2026-10-25&estado=enviado', p.token)
    ).json(),
  );
  assert.equal(enviados.datos.length, 0);
  await enEmpresa(p.cuenta.id, async () => {
    const r = await cliente.query('SELECT estado,atendido_en FROM recordatorio_cobro');
    assert.equal(r.rows[0].estado, 'enviado');
    assert.ok(r.rows[0].atendido_en);
    assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 1);
  });
});
test('continuar un lote de cien y repetirlo conserva ciento cinco avisos únicos', async () => {
  const { p, c, notas } = await preparar();
  assert.ok(notas[0]);
  await enEmpresa(p.cuenta.id, async () => {
    // Cabeceras sintéticas para medir el recorrido del trabajo; no se generan ventas mediante la API.
    await cliente.query(
      `INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,folio,estado,condicion_pago,fecha_emision,fecha_vencimiento,subtotal,total,saldo,emitida_en,clave_emision,version_emision,creado_por)
   SELECT $1,$2,$3,'NV-LOTE-'||n,'emitida','contado','2026-10-25','2026-10-25',100.01,100.01,100.01,now(),uuidv7()::text,1,$3 FROM generate_series(1,104)n`,
      [p.cuenta.id, c, p.cuenta.membresia_id],
    );
  });
  const primera = await generar(p);
  assert.equal(primera.creadas, 100);
  assert.ok(primera.cursor);
  const segunda = await generar(p, primera.cursor);
  assert.equal(segunda.creadas, 5);
  assert.equal(segunda.cursor, null);
  assert.equal((await generar(p, primera.cursor)).creadas, 0);
  const repetida = await generar(p);
  assert.equal(repetida.creadas, 0);
  await enEmpresa(p.cuenta.id, async () => {
    assert.equal((await cliente.query('SELECT id FROM recordatorio_cobro')).rowCount, 105);
    assert.equal((await cliente.query('SELECT id FROM notificacion')).rowCount, 105);
  });
});
