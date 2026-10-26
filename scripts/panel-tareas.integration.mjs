import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, padre, enEmpresa } from './crm-fixture.mjs';
import { cliente } from './auth-fixture.mjs';
import { calendarioPanel } from '../packages/shared/dist/index.js';
import { conPanel, tareasPanel, tareaPanel } from './panel-fixture.mjs';
test('día local incluye ambos extremos interiores aun con 25 horas y filtra privacidad y asignación', async () => {
  const p = await iniciar('vendedor', 'negocio'),
    cl = await padre(p),
    privado = await padre(p),
    ajeno = await padre(p, false);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE empresa SET zona_horaria='America/Tijuana' WHERE id=$1", [p.cuenta.id]),
  );
  const cal = calendarioPanel(new Date('2026-11-01T17:00:00Z'), 'America/Tijuana');
  for (const posicion of /** @type {const} */ ([
    'inicio',
    'final',
    'antes',
    'despues',
    'sin_fecha',
  ]))
    await tareaPanel(p, cl, cal.fecha_corte, posicion);
  await tareaPanel(p, cl, cal.fecha_corte, 'inicio', 'hecha');
  await tareaPanel(p, cl, cal.fecha_corte, 'inicio', 'pendiente', p.cuenta.membresia_id, true);
  await tareaPanel(p, cl, cal.fecha_corte, 'inicio', 'pendiente', null);
  await tareaPanel(p, null, cal.fecha_corte);
  await tareaPanel(p, ajeno, cal.fecha_corte);
  await tareaPanel(p, privado, cal.fecha_corte);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE empresa_id=$1 AND id=$2', [
      p.cuenta.id,
      privado,
    ]),
  );
  assert.deepEqual(await conPanel(p, (c) => tareasPanel({ ...c, calendario: cal })), {
    hoy: 3,
    alcance: 'propios',
  });
});
test('contador no recibe tareas CRM y otra empresa no hereda el conteo', async () => {
  const a = await iniciar('dueno', 'negocio'),
    hoy = await conPanel(a, async (c) => c.calendario.fecha_corte);
  await tareaPanel(a, null, hoy);
  const p = await iniciar('dueno', 'negocio');
  assert.deepEqual(await conPanel(p, tareasPanel), { hoy: 0, alcance: 'todos' });
  const contador = await iniciar('contador', 'negocio');
  assert.equal(await conPanel(contador, tareasPanel), null);
});
