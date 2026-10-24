import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, pedir, enEmpresa } from './crm-fixture.mjs';
import {
  crearId,
  notaVentaCopiaSyncSchema,
  syncPushRespuestaSchema,
} from '../packages/shared/dist/index.js';

/** @param {string} cliente_id */
function captura(cliente_id) {
  return {
    cliente_id,
    fecha_emision: '2026-10-21',
    condicion_pago: 'contado',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.500',
        precio_unitario: '10.01',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  };
}
/** @param {string} clienteId */
function operacion(clienteId) {
  return {
    op_id: crearId(),
    entidad: 'nota_venta',
    entidad_id: crearId(),
    tipo: 'nota_venta.crear',
    base_version: null,
    datos: { captura: captura(clienteId) },
    creada_en: new Date().toISOString(),
  };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {unknown[]} operaciones */
async function push(p, operaciones) {
  const r = await pedir('POST', 'sync/push', p.token, { operaciones });
  assert.equal(r.status, 200, await r.clone().text());
  return syncPushRespuestaSchema.parse(await r.json()).resultados;
}
test('alta sync conserva UUID, asigna folio oficial y repite la respuesta sin duplicar partidas', async () => {
  const p = await iniciar();
  const c = await padre(p);
  const op = operacion(c);
  const [resultado] = await push(p, [op]);
  assert.ok(resultado);
  assert.equal(resultado.estado, 'ok');
  const copia = notaVentaCopiaSyncSchema.parse(resultado.datos);
  assert.equal(copia.id, op.entidad_id);
  assert.equal(copia.folio, 'NV-000001');
  assert.equal(copia.folio_local, 'Borrador local');
  assert.equal(copia.total, '17.42');
  assert.equal(copia.partidas.length, 1);
  assert.deepEqual(await push(p, [op]), [resultado]);
  const r = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT (SELECT count(*)::int FROM nota_venta) documentos,(SELECT count(*)::int FROM nota_venta_partida) partidas,(SELECT count(*)::int FROM operacion_sync WHERE entidad_tipo='nota_venta') operaciones",
    ),
  );
  assert.deepEqual(r.rows, [{ documentos: 1, partidas: 1, operaciones: 1 }]);
});
test('una operación de otra empresa no puede vincular al cliente ajeno', async () => {
  const a = await iniciar(),
    b = await iniciar();
  const c = await padre(a);
  const [r] = await push(b, [operacion(c)]);
  assert.equal(r?.estado, 'rechazada');
  assert.ok(r && 'code' in r);
  assert.equal(r.code, 'NO_ENCONTRADO');
});
