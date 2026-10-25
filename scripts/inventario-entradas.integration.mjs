import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearId, movimientoRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, enEmpresa, error } from './crm-fixture.mjs';
import { productosStock, moverStock } from './inventario-api-fixture.mjs';
test('entrada con milésimas, costo y motivo; repetición normalizada y auditoría única', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.1',
      costo_unitario: '2.1',
      motivo: 'Entrada sintética',
    };
  const r = await moverStock(p, 'entradas', e, clave);
  assert.equal(r.status, 201, await r.clone().text());
  const a = movimientoRespuestaSchema.parse(await r.json());
  assert.equal(a.cantidad, '0.100');
  assert.equal(a.costo_unitario, '2.10');
  assert.equal(a.creado_por, p.cuenta.membresia_id);
  assert.equal('clave_idempotencia' in a, false);
  assert.equal('solicitud_hash' in a, false);
  const repetido = await moverStock(
    p,
    'entradas',
    { ...e, cantidad: '0.100', costo_unitario: '2.10', motivo: ' Entrada sintética ' },
    clave,
  );
  assert.equal(repetido.status, 201);
  assert.deepEqual(await repetido.json(), a);
  await error(
    await moverStock(p, 'entradas', { ...e, cantidad: '2' }, clave),
    409,
    'ESTADO_INVALIDO',
  );
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT cantidad::text,(SELECT count(*)::int FROM bitacora_auditoria WHERE empresa_id=$1 AND entidad_tipo='movimiento_inventario') auditorias FROM existencia WHERE empresa_id=$1 AND producto_id=$2",
      [p.cuenta.id, s.ids[0]],
    ),
  );
  assert.equal(d.rows[0].cantidad, '0.100');
  assert.equal(d.rows[0].auditorias, 1);
});
test('cuatro solicitudes concurrentes crean un único movimiento y existencia', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '0.001',
      motivo: 'Entrada concurrente',
    };
  const resultados = await Promise.all(
      Array.from({ length: 4 }, () => moverStock(p, 'entradas', e, clave)),
    ),
    ids = [];
  for (const r of resultados) {
    assert.equal(r.status, 201, await r.clone().text());
    ids.push(movimientoRespuestaSchema.parse(await r.json()).id);
  }
  assert.equal(new Set(ids).size, 1);
  const d = await enEmpresa(p.cuenta.id, () =>
    cliente.query('SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2', [
      p.cuenta.id,
      s.ids[0],
    ]),
  );
  assert.equal(d.rows[0].cantidad, '0.001');
});
test('caja registra sin costos; vendedor y contador no pueden mover', async () => {
  const p = await iniciar('caja_almacen', 'negocio'),
    s = await productosStock(p),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '1',
      motivo: 'Entrada de caja',
    };
  const r = await moverStock(p, 'entradas', e);
  assert.equal(r.status, 201);
  assert.equal('costo_unitario' in (await r.json()), false);
  await error(
    await moverStock(p, 'entradas', { ...e, costo_unitario: '2.00' }),
    403,
    'SIN_PERMISO',
  );
  for (const rol of /** @type {const} */ (['vendedor', 'contador'])) {
    const b = await iniciar(rol, 'negocio');
    await error(await moverStock(b, 'entradas', e), 403, 'SIN_PERMISO');
  }
});
test('entrada exige clave y motivo, no cruza empresas y reautoriza un reintento', async () => {
  const p = await iniciar('dueno', 'negocio'),
    s = await productosStock(p),
    b = await iniciar('dueno', 'negocio'),
    clave = crearId(),
    e = {
      almacen_id: s.almacen_id,
      producto_id: s.ids[0],
      cantidad: '1',
      motivo: 'Entrada privada',
    };
  await error(await moverStock(p, 'entradas', e, null), 400, 'VALIDACION');
  await error(await moverStock(p, 'entradas', { ...e, motivo: ' ' }), 400, 'VALIDACION');
  await error(await moverStock(b, 'entradas', e), 404, 'NO_ENCONTRADO');
  assert.equal((await moverStock(p, 'entradas', e, clave)).status, 201);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
  );
  await error(await moverStock(p, 'entradas', e, clave), 403, 'SIN_PERMISO');
});
