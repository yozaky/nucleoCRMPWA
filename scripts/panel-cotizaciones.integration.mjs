import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciar, padre } from './crm-fixture.mjs';
import { conPanel, cotizacionesPanel, cotizacionPanel } from './panel-fixture.mjs';
test('cierre del mes conserva denominador, excluye borradores y cuenta enviadas vigentes de otros meses', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cl = await padre(p),
    cal = await conPanel(p, async (c) => c.calendario);
  for (const estado of ['borrador', 'enviada', 'aceptada', 'convertida', 'rechazada', 'vencida'])
    await cotizacionPanel(p, cl, cal.fecha_corte, estado);
  await cotizacionPanel(p, cl, cal.periodo.inicio_mes_anterior, 'enviada');
  await cotizacionPanel(
    p,
    cl,
    cal.periodo.inicio_mes_anterior,
    'enviada',
    cal.periodo.fin_mes_anterior,
  );
  await cotizacionPanel(p, cl, cal.fecha_corte, 'aceptada', null, p.cuenta.membresia_id, true);
  assert.deepEqual(await conPanel(p, cotizacionesPanel), {
    abiertas: 2,
    evaluadas_mes: 5,
    ganadas_mes: 2,
    cierre_pct: '40.00',
  });
});
test('cotizaciones del vendedor filtran autor y cliente; sin base no se inventa un porcentaje', async () => {
  const p = await iniciar('vendedor', 'negocio'),
    cl = await padre(p),
    ajeno = await padre(p, false),
    hoy = await conPanel(p, async (c) => c.calendario.fecha_corte);
  assert.deepEqual(await conPanel(p, cotizacionesPanel), {
    abiertas: 0,
    evaluadas_mes: 0,
    ganadas_mes: 0,
    cierre_pct: null,
  });
  await cotizacionPanel(p, cl, hoy, 'aceptada');
  await cotizacionPanel(p, ajeno, hoy, 'rechazada');
  await cotizacionPanel(p, cl, hoy, 'rechazada', null, null);
  assert.deepEqual(await conPanel(p, cotizacionesPanel), {
    abiertas: 0,
    evaluadas_mes: 1,
    ganadas_mes: 1,
    cierre_pct: '100.00',
  });
});
