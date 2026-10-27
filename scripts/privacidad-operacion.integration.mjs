import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, syncPushRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa, descargar, error, oportunidad } from './crm-fixture.mjs';
import { nota } from './pagos-fixture.mjs';
import { preparar, generar } from './recordatorios-fixture.mjs';
test('una edición REST u offline no reactiva contacto retirado', async () => {
  const p = await iniciar(),
    c = await padre(p);
  const d = await (
    await pedir('POST', `clientes/${c}/privacidad/oposicion`, p.token, { version: 1 })
  ).json();
  await error(
    await pedir('PATCH', `clientes/${c}`, p.token, {
      version: d.cliente.version,
      acepta_contacto: true,
    }),
    409,
    'ESTADO_INVALIDO',
  );
  const r = await pedir('POST', 'sync/push', p.token, {
    operaciones: [
      {
        op_id: crearId(),
        tipo: 'cliente.actualizar',
        entidad: 'cliente',
        entidad_id: c,
        base_version: d.cliente.version,
        datos: { acepta_contacto: true },
        creada_en: new Date().toISOString(),
      },
    ],
  });
  assert.equal(r.status, 200);
  const resultado = syncPushRespuestaSchema.parse(await r.json()).resultados[0];
  assert.notEqual(resultado?.estado, 'ok');
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (await cliente.query('SELECT acepta_contacto FROM cliente WHERE id=$1', [c])).rows[0]
        .acepta_contacto,
      false,
    ),
  );
  const edicion = await pedir('PATCH', `clientes/${c}`, p.token, {
    version: d.cliente.version,
    nombre: 'Nombre rectificado',
  });
  assert.equal(edicion.status, 200);
});
test('bloqueo retira datos operativos, publicaciones sync y PDF sin borrar ventas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    o = await oportunidad(p, c),
    n = await nota(p, c);
  const inicial = await descargar(p.token);
  const f = await (await pedir('GET', `clientes/${c}/privacidad`, p.token)).json();
  assert.equal(
    (
      await pedir('POST', `clientes/${c}/privacidad/bloquear`, p.token, {
        version: f.cliente.version,
      })
    ).status,
    200,
  );
  assert.equal((await pedir('GET', `clientes/${c}`, p.token)).status, 404);
  assert.equal((await pedir('GET', `oportunidades/${o.fila.id}`, p.token)).status, 404);
  assert.notEqual((await pedir('GET', `notas-venta/${n.id}/pdf`, p.token)).status, 200);
  const pull = await descargar(p.token, 'pull', inicial.cursor);
  assert.ok(
    pull.cambios.some(
      (f) => f.entidad === 'cliente' && f.id === c && f.accion === 'delete' && f.datos === null,
    ),
  );
  await enEmpresa(p.cuenta.id, async () =>
    assert.equal(
      (await cliente.query('SELECT total::text FROM nota_venta WHERE id=$1', [n.id])).rows[0].total,
      '100.01',
    ),
  );
});
test('bloquear detiene también la generación de recordatorios', async () => {
  const { p, c } = await preparar();
  const f = await (await pedir('GET', `clientes/${c}/privacidad`, p.token)).json();
  assert.equal(
    (
      await pedir('POST', `clientes/${c}/privacidad/bloquear`, p.token, {
        version: f.cliente.version,
      })
    ).status,
    200,
  );
  assert.equal((await generar(p)).creadas, 0);
});
