import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fechaCalendarioEmpresa } from '../packages/shared/dist/index.js';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, oportunidad } from './crm-fixture.mjs';
import { nota, pagar, entrada } from './pagos-fixture.mjs';
const req = createRequire(import.meta.url);
const { PrismaService } = req('../apps/api/dist/common/prisma.js');
const { AnonimizarClienteService } = req(
  '../apps/api/dist/privacidad/anonimizar-cliente.service.js',
);
const servicio = () => new AnonimizarClienteService(app.get(PrismaService));
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c @param {string|undefined} fecha */
async function programar(p, c, fecha = undefined) {
  const ruta = `clientes/${c}/privacidad`;
  const f = await (await pedir('GET', ruta, p.token)).json();
  await pedir('POST', ruta + '/bloquear', p.token, { version: f.cliente.version });
  const d = await (await pedir('GET', ruta + '/conservacion', p.token)).json();
  const r = await pedir('PUT', ruta + '/conservacion', p.token, {
    cliente_version: d.cliente.version,
    version: null,
    fecha: fecha ?? fechaCalendarioEmpresa(new Date(), d.zona_horaria),
    motivo: 'Revisión sintética de datos comerciales y respaldos finalizada',
    revision_confirmada: true,
  });
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}
test('trabajo durable anonimiza la operación, preserva dinero y no repite', async () => {
  const p = await iniciar(),
    c = await padre(p),
    n = await nota(p, c);
  await oportunidad(p, c);
  assert.equal(
    (
      await pagar(
        p,
        entrada(c, { aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '40.01' }] }),
      )
    ).status,
    201,
  );
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO contacto(empresa_id,cliente_id,nombre,correo) VALUES($1,$2,'Persona sintética','persona@example.test')",
      [p.cuenta.id, c],
    ),
  );
  await programar(p, c);
  const e = { empresa_id: p.cuenta.id, cliente_id: c };
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM nucleo_jobs.job WHERE name='privacidad_anonimizar' AND data->>'cliente_id'=$1",
          [c],
        )
      ).rowCount,
      1,
    ),
  );
  assert.deepEqual((await Promise.all([servicio().procesar(e), servicio().procesar(e)])).sort(), [
    false,
    true,
  ]);
  assert.equal(await servicio().procesar(e), false);
  await enEmpresa(p.cuenta.id, async () => {
    const f = (
      await cliente.query(
        'SELECT nombre,correo,rfc,acepta_contacto,anonimizado_en FROM cliente WHERE id=$1',
        [c],
      )
    ).rows[0];
    assert.equal(f.nombre, 'Cliente anonimizado');
    assert.equal(f.correo, null);
    assert.equal(f.rfc, null);
    assert.equal(f.acepta_contacto, false);
    assert.ok(f.anonimizado_en);
    const v = (
      await cliente.query(
        'SELECT total::text,saldo::text,total_pagado::text FROM nota_venta WHERE id=$1',
        [n.id],
      )
    ).rows[0];
    assert.deepEqual(v, { total: '100.01', saldo: '60.00', total_pagado: '40.01' });
    assert.equal(
      (await cliente.query('SELECT nombre,correo FROM contacto WHERE cliente_id=$1', [c])).rows[0]
        .correo,
      null,
    );
    assert.equal(
      (await cliente.query('SELECT titulo FROM oportunidad WHERE cliente_id=$1', [c])).rows[0]
        .titulo,
      'Oportunidad de cliente anonimizado',
    );
    assert.equal(
      (
        await cliente.query(
          "SELECT id FROM bitacora_auditoria WHERE entidad_tipo='cliente_anonimizacion' AND entidad_id=$1",
          [c],
        )
      ).rowCount,
      1,
    );
  });
});
test('fecha futura, cancelación y empresa ajena no ejecutan el retiro', async () => {
  const p = await iniciar(),
    c = await padre(p),
    otro = await iniciar();
  const d = await programar(p, c, '2090-01-01');
  assert.equal(await servicio().procesar({ empresa_id: p.cuenta.id, cliente_id: c }), false);
  assert.equal(await servicio().procesar({ empresa_id: otro.cuenta.id, cliente_id: c }), false);
  assert.equal(
    (
      await pedir('POST', `clientes/${c}/privacidad/conservacion/cancelar`, p.token, {
        version: d.programacion.version,
      })
    ).status,
    200,
  );
  assert.equal(await servicio().procesar({ empresa_id: p.cuenta.id, cliente_id: c }), false);
});
test('el retiro y su evidencia se revierten en la misma transacción', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await programar(p, c);
  await assert.rejects(
    enEmpresa(p.cuenta.id, async () => {
      assert.equal(
        (await cliente.query('SELECT public.anonimizar_cliente_programado($1) hecho', [c])).rows[0]
          .hecho,
        true,
      );
      throw Error('Fallo sintético posterior');
    }),
  );
  const f = await (await pedir('GET', `clientes/${c}/privacidad/conservacion`, p.token)).json();
  assert.equal(f.cliente.anonimizado_en, null);
  assert.equal(f.programacion.estado, 'programada');
  assert.equal(await servicio().procesar({ empresa_id: p.cuenta.id, cliente_id: c }), true);
});
test('el volumen excesivo no produce anonimización parcial', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await programar(p, c);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO contacto(empresa_id,cliente_id,nombre) SELECT $1,$2,'Contacto sintético' FROM generate_series(1,2001)",
      [p.cuenta.id, c],
    ),
  );
  await assert.rejects(servicio().procesar({ empresa_id: p.cuenta.id, cliente_id: c }));
  const f = await (await pedir('GET', `clientes/${c}/privacidad/conservacion`, p.token)).json();
  assert.equal(f.cliente.anonimizado_en, null);
});
