import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { panelResumenSchema } from '../packages/shared/dist/index.js';
import { conPanel, notaPanel } from './panel-fixture.mjs';
test('repite una copia vigente e invalida nuevas ventas y cambios de privacidad', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cl = await padre(p),
    hoy = await conPanel(p, async (c) => c.calendario.fecha_corte);
  const leer = async () => {
    const r = await pedir('GET', 'panel/resumen', p.token);
    assert.equal(r.status, 200, await r.clone().text());
    return panelResumenSchema.parse(await r.json());
  };
  const a = await leer(),
    b = await leer();
  assert.deepEqual(a, b);
  await notaPanel(p, cl, '1.01', hoy);
  const c = await leer();
  assert.equal(c.ventas?.mes_actual, '1.01');
  assert.notEqual(c.generado_en, a.generado_en);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      cl,
    ]),
  );
  const d = await leer();
  assert.equal(d.ventas?.mes_actual, '0.00');
  assert.equal(d.cobranza?.pendiente, '0.00');
});
