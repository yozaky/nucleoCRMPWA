import assert from 'node:assert/strict';
import { crearId, syncPushRespuestaSchema } from '../packages/shared/dist/index.js';
import { pedir } from './crm-fixture.mjs';
/** @param {import('../packages/shared/dist/index.js').OperacionPush['entidad']} entidad @param {string} accion @param {import('../packages/shared/dist/index.js').OperacionPush['datos']} datos @param {string} id @param {number|null} base @returns {import('../packages/shared/dist/index.js').OperacionPush} */
export function operacion(entidad, accion, datos, id = crearId(), base = null) {
  return {
    op_id: crearId(),
    tipo: `${entidad}.${accion}`,
    entidad,
    entidad_id: id,
    base_version: base,
    datos,
    creada_en: '2026-01-01T00:00:00Z',
  };
}
/** @param {string} token @param {import('../packages/shared/dist/index.js').OperacionPush[]} operaciones */
export async function push(token, operaciones) {
  const r = await pedir('POST', 'sync/push', token, { operaciones });
  assert.equal(r.status, 200);
  return syncPushRespuestaSchema.parse(await r.json()).resultados;
}
/** @param {string} token @param {import('../packages/shared/dist/index.js').OperacionPush} op */
export async function unico(token, op) {
  const r = (await push(token, [op]))[0];
  assert.ok(r);
  return r;
}
/** @param {import('../packages/shared/dist/index.js').ResultadoSync} r @param {string} code */
export function rechazo(r, code) {
  assert.equal(r.estado, 'rechazada');
  assert.ok('code' in r);
  assert.equal(r.code, code);
  assert.equal('datos' in r, false);
}
