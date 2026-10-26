import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app } from './auth-fixture.mjs';
import { iniciar, padre, pedir, error } from './crm-fixture.mjs';
import { panelResumenSchema } from '../packages/shared/dist/index.js';
import { conPanel, notaPanel } from './panel-fixture.mjs';
test('resumen HTTP único entrega cinco indicadores oficiales y cabecera privada', async () => {
  const p = await iniciar('dueno', 'negocio'),
    cl = await padre(p),
    hoy = await conPanel(p, async (c) => c.calendario.fecha_corte);
  await notaPanel(p, cl, '12.34', hoy);
  const r = await pedir('GET', 'panel/resumen', p.token);
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const d = panelResumenSchema.parse(await r.json());
  assert.equal(d.ventas?.mes_actual, '12.34');
  assert.equal(d.cobranza?.pendiente, '12.34');
  assert.equal(d.cotizaciones?.abiertas, 0);
  assert.equal(d.inventario?.bajo_minimo, 0);
  assert.equal(d.tareas?.hoy, 0);
  assert.equal(JSON.stringify(d).includes(cl), false);
  assert.equal(JSON.stringify(d).includes('costo'), false);
});
test('resumen sin datos conserva días en cero y porcentajes sin base', async () => {
  const p = await iniciar('dueno', 'negocio'),
    r = await pedir('GET', 'panel/resumen', p.token);
  assert.equal(r.status, 200, await r.clone().text());
  const d = panelResumenSchema.parse(await r.json());
  assert.equal(d.ventas?.mes_actual, '0.00');
  assert.equal(d.ventas?.variacion_pct, null);
  assert.ok(d.ventas?.serie.length);
  assert.ok(d.ventas.serie.every((f) => f.total === '0.00'));
  assert.equal(d.cotizaciones?.cierre_pct, null);
});
test('endpoint exige sesión, rol y capacidad del plan', async () => {
  await error(await pedir('GET', 'panel/resumen'), 401, 'NO_AUTENTICADO');
  const p = await iniciar('dueno', 'inicio');
  await error(await pedir('GET', 'panel/resumen', p.token), 403, 'CAPACIDAD_NO_DISPONIBLE');
  const caja = await iniciar('caja_almacen', 'negocio');
  await error(await pedir('GET', 'panel/resumen', caja.token), 403, 'SIN_PERMISO');
});
test('OpenAPI documenta resumen autenticado y sus cinco indicadores', () => {
  const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
  /** @type {typeof import('../apps/api/node_modules/@nestjs/swagger/dist/index.js')} */
  const { SwaggerModule, DocumentBuilder } = requireApi('@nestjs/swagger');
  const { cleanupOpenApiDoc } = requireApi('nestjs-zod');
  /** @type {ReturnType<typeof SwaggerModule.createDocument>} */
  const documento = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()),
  );
  const op = documento.paths['/api/v1/panel/resumen']?.get;
  assert.ok(op);
  assert.ok(op.security?.some((s) => Object.hasOwn(s, 'bearer')));
  const r = op.responses['200'];
  assert.ok(r && 'content' in r);
  const schema = r.content?.['application/json']?.schema;
  assert.ok(schema && '$ref' in schema);
  const nombre = schema.$ref.split('/').at(-1);
  assert.ok(nombre);
  const salida = documento.components?.schemas?.[nombre];
  assert.ok(salida && 'properties' in salida);
  for (const k of ['ventas', 'cobranza', 'cotizaciones', 'inventario', 'tareas'])
    assert.ok(salida.properties?.[k]);
});
