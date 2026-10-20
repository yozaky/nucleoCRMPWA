import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { app, cliente } from './auth-fixture.mjs';
import { iniciar, pedir, padre, enEmpresa, error, oportunidad } from './crm-fixture.mjs';
import {
  actividadSchema,
  lineaTiempoRespuestaSchema,
  crearId,
} from '../packages/shared/dist/index.js';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/common/tenant-context.js')} */
const { TenantContext } = requireApi('./dist/common/tenant-context.js');
/** @type {typeof import('../apps/api/src/crm/actividades.service.js')} */
const { ActividadesService } = requireApi('./dist/crm/actividades.service.js');
/** @param {string} token @param {string} c @param {string} q */
async function listar(token, c, q = '') {
  const r = await pedir('GET', `clientes/${c}/linea-de-tiempo${q}`, token);
  assert.equal(r.status, 200);
  return lineaTiempoRespuestaSchema.parse(await r.json());
}
test('actividades: Gratis permite registro manual, autor de sesión y cursor cronológico', async () => {
  const p = await iniciar('dueno', 'gratis');
  const c = await padre(p);
  for (const tipo of ['llamada', 'whatsapp', 'correo', 'visita']) {
    const r = await pedir('POST', `clientes/${c}/actividades`, p.token, {
      tipo,
      resumen: 'Seguimiento sintético',
    });
    assert.equal(r.status, 201);
    const f = actividadSchema.parse(await r.json());
    assert.equal(f.autor_id, p.cuenta.membresia_id);
    assert.equal(f.ref_id, null);
  }
  const a = await listar(p.token, c, '?limit=2');
  assert.equal(a.datos.length, 2);
  assert.ok(a.siguiente_cursor);
  const b = await listar(p.token, c, `?limit=2&cursor=${a.siguiente_cursor}`);
  assert.equal(b.datos.length, 2);
  assert.equal(b.siguiente_cursor, null);
  assert.equal(new Set([...a.datos, ...b.datos].map((f) => f.id)).size, 4);
  await error(
    await pedir('GET', `clientes/${c}/linea-de-tiempo?cursor=invalido`, p.token),
    400,
    'VALIDACION',
  );
});
test('actividades: no se falsifican eventos automáticos, actor o fecha', async () => {
  const p = await iniciar();
  const c = await padre(p);
  for (const e of [
    { tipo: 'documento', resumen: 'No' },
    { tipo: 'cambio_etapa', resumen: 'No' },
    { tipo: 'llamada', resumen: 'No', autor_id: crearId() },
    { tipo: 'correo', resumen: 'No', ocurrio_en: new Date().toISOString() },
  ])
    await error(await pedir('POST', `clientes/${c}/actividades`, p.token, e), 400, 'VALIDACION');
  assert.equal((await listar(p.token, c)).datos.length, 0);
});
test('actividades: eventos de etapa y documento se integran en la transacción del dominio', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const { fila, etapas } = await oportunidad(p, c);
  const destino = etapas.find((e) => e.id !== fila.etapa_id && e.tipo === 'abierta');
  assert.ok(destino);
  assert.equal(
    (
      await pedir('POST', `oportunidades/${fila.id}/mover`, p.token, {
        version: 1,
        etapa_id: destino.id,
      })
    ).status,
    200,
  );
  const tenant = app.get(TenantContext);
  const servicio = app.get(ActividadesService);
  const sesion = {
    empresa_id: p.cuenta.id,
    usuario_id: p.cuenta.usuario_id,
    membresia_id: p.cuenta.membresia_id,
    rol: 'dueno',
  };
  await tenant.ejecutar(sesion, () =>
    servicio.documento(c, 'cotizacion', crearId(), 'Cotización enviada'),
  );
  await assert.rejects(
    tenant.ejecutar(sesion, async () => {
      await servicio.documento(c, 'pedido', crearId(), 'No debe quedar');
      throw new Error('Reversión sintética.');
    }),
  );
  assert.deepEqual((await listar(p.token, c)).datos.map((f) => f.tipo).sort(), [
    'cambio_etapa',
    'documento',
  ]);
});
test('actividades: empresas, cliente bloqueado y alcance propio', async () => {
  const a = await iniciar('vendedor');
  const c = await padre(a);
  const b = await iniciar();
  await error(await pedir('GET', `clientes/${c}/linea-de-tiempo`, b.token), 404, 'NO_ENCONTRADO');
  await error(
    await pedir('POST', `clientes/${c}/actividades`, b.token, { tipo: 'visita', resumen: 'No' }),
    404,
    'NO_ENCONTRADO',
  );
  await enEmpresa(a.cuenta.id, () =>
    cliente.query('UPDATE cliente SET responsable_id=NULL WHERE id=$1', [c]),
  );
  await error(await pedir('GET', `clientes/${c}/linea-de-tiempo`, a.token), 404, 'NO_ENCONTRADO');
});
test('actividades: clientes todos no permite ver etapas de oportunidades ajenas', async () => {
  const p = await iniciar('vendedor');
  const c = await padre(p);
  const { fila, etapas } = await oportunidad(p, c);
  const destino = etapas.find((e) => e.id !== fila.etapa_id && e.tipo === 'abierta');
  assert.ok(destino);
  await pedir('POST', `oportunidades/${fila.id}/mover`, p.token, {
    version: 1,
    etapa_id: destino.id,
  });
  assert.equal((await listar(p.token, c)).datos.length, 1);
  await enEmpresa(p.cuenta.id, async () => {
    await cliente.query("UPDATE membresia SET alcance_datos='todos' WHERE id=$1", [
      p.cuenta.membresia_id,
    ]);
    await cliente.query('UPDATE oportunidad SET responsable_id=NULL WHERE id=$1', [fila.id]);
  });
  assert.equal((await listar(p.token, c)).datos.length, 0);
});
for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test(`actividades: permisos de ${rol}`, async () => {
    const p = await iniciar(rol, 'negocio');
    const c = await padre(p);
    const r = await pedir('GET', `clientes/${c}/linea-de-tiempo`, p.token);
    if (rol === 'contador') assert.equal(r.status, 200);
    else await error(r, 403, 'SIN_PERMISO');
    await error(
      await pedir('POST', `clientes/${c}/actividades`, p.token, { tipo: 'llamada', resumen: 'No' }),
      403,
      'SIN_PERMISO',
    );
  });
