import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { pagar, entrada, nota } from './pagos-fixture.mjs';
import { conPanel, cobranzaPanel, notaPanel } from './panel-fixture.mjs';

test('el panel usa solo la moneda predeterminada aunque el cliente tenga notas en dos monedas', async () => {
  const p = await iniciar('dueno', 'negocio');
  const c = await padre(p);
  await nota(p, c, '10.25', '2026-10-24');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET moneda='EUR' WHERE id=$1", [p.cuenta.id]),
  );
  await nota(p, c, '25.50', '2026-10-24');
  assert.equal(await conPanel(p, async (contexto) => contexto.moneda), 'EUR');
  assert.equal((await conPanel(p, cobranzaPanel))?.pendiente, '25.50');
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET moneda='MXN' WHERE id=$1", [p.cuenta.id]),
  );
  assert.equal((await conPanel(p, cobranzaPanel))?.pendiente, '10.25');
});
test('pendiente y vencida usan saldo actual sin duplicar aplicaciones ni descontar anticipos', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cl = await padre(p);
  const hoy = await conPanel(p, async (c) => c.calendario.fecha_corte);
  const ayer = new Date(hoy + 'T00:00:00Z');
  ayer.setUTCDate(ayer.getUTCDate() - 1);
  const a = await notaPanel(p, cl, '10.01', hoy),
    b = await notaPanel(p, cl, '5.03', ayer.toISOString().slice(0, 10));
  const pago = await pagar(
    p,
    entrada(cl, {
      monto: '20.02',
      aplicaciones: [
        { nota_venta_id: a, monto_aplicado: '2.00' },
        { nota_venta_id: b, monto_aplicado: '1.01' },
      ],
    }),
  );
  assert.equal(pago.status, 201, await pago.clone().text());
  assert.deepEqual(await conPanel(p, cobranzaPanel), { pendiente: '12.03', vencida: '4.02' });
});
test('cobranza filtra clientes privados, otras empresas y documentos ajenos', async () => {
  const a = await iniciar('dueno', 'negocio'),
    ca = await padre(a),
    fecha = await conPanel(a, async (c) => c.calendario.fecha_corte);
  await notaPanel(a, ca, '999.99', fecha);
  const p = await iniciar('vendedor', 'negocio'),
    cl = await padre(p),
    ajeno = await padre(p, false);
  await notaPanel(p, cl, '1.01', fecha);
  await notaPanel(p, ajeno, '500.00', fecha);
  await notaPanel(p, cl, '777.77', fecha, null);
  assert.deepEqual(await conPanel(p, cobranzaPanel), { pendiente: '1.01', vencida: '0.00' });
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      cl,
    ]),
  );
  assert.deepEqual(await conPanel(p, cobranzaPanel), { pendiente: '0.00', vencida: '0.00' });
});
