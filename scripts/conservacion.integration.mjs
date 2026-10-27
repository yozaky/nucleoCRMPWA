import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, padre, pedir, error, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
const ruta = (/** @type {string} */ id) => `clientes/${id}/privacidad/conservacion`;
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} c */
async function entrada(p, c) {
  const f = await (await pedir('GET', ruta(c), p.token)).json();
  return {
    cliente_version: f.cliente.version,
    version: f.programacion?.version ?? null,
    fecha: '2090-01-01',
    motivo: 'Conservación revisada para el caso sintético',
    revision_confirmada: true,
  };
}
test('exige bloqueo, revisión explícita y fecha válida; programación y cancelación versionadas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    e = await entrada(p, c);
  await error(await pedir('PUT', ruta(c), p.token, e), 409, 'ESTADO_INVALIDO');
  assert.equal(
    (await pedir('POST', `clientes/${c}/privacidad/bloquear`, p.token, { version: 1 })).status,
    200,
  );
  const v = await entrada(p, c);
  assert.equal(
    (await pedir('PUT', ruta(c), p.token, { ...v, revision_confirmada: false })).status,
    400,
  );
  assert.equal((await pedir('PUT', ruta(c), p.token, { ...v, fecha: '2020-01-01' })).status, 400);
  const r = await pedir('PUT', ruta(c), p.token, v);
  assert.equal(r.status, 200, await r.clone().text());
  const d = await r.json();
  await error(await pedir('PUT', ruta(c), p.token, v), 409, 'VERSION_CONFLICT');
  const cancelada = await pedir('POST', ruta(c) + '/cancelar', p.token, {
    version: d.programacion.version,
  });
  assert.equal(cancelada.status, 200);
  assert.equal((await cancelada.json()).programacion.estado, 'cancelada');
});
test('aislamiento y rol; cancelar no reactiva al cliente', async () => {
  const p = await iniciar(),
    c = await padre(p),
    otro = await iniciar();
  await error(await pedir('GET', ruta(c), otro.token), 404, 'NO_ENCONTRADO');
  const vendedor = await iniciar('vendedor'),
    v = await padre(vendedor);
  await error(await pedir('GET', ruta(v), vendedor.token), 403, 'SIN_PERMISO');
  await pedir('POST', `clientes/${c}/privacidad/bloquear`, p.token, { version: 1 });
  await pedir('PUT', ruta(c), p.token, await entrada(p, c));
  const f = await (await pedir('GET', ruta(c), p.token)).json();
  await pedir('POST', ruta(c) + '/cancelar', p.token, { version: f.programacion.version });
  await enEmpresa(p.cuenta.id, async () =>
    assert.ok(
      (await cliente.query('SELECT bloqueado_en FROM cliente WHERE id=$1', [c])).rows[0]
        .bloqueado_en,
    ),
  );
});
