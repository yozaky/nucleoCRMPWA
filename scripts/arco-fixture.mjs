import assert from 'node:assert/strict';
import { cliente } from './auth-fixture.mjs';
import { enEmpresa, pedir, padre } from './crm-fixture.mjs';
import { arcoDetalleSchema } from '../packages/shared/dist/index.js';
export const rutaArco = 'privacidad/solicitudes-arco';
/** @param {Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>} p @param {string} c @param {import('../packages/shared/dist/index.js').ArcoCrear['derecho']} derecho */
export async function entradaArco(p, c, derecho = 'acceso') {
  const id = await enEmpresa(
    p.cuenta.id,
    async () => (await cliente.query('SELECT uuidv7() id')).rows[0].id,
  );
  return {
    id: /** @type {string} */ (id),
    cliente_id: c,
    usuario_id: null,
    derecho,
    solicitante: 'Persona sintética',
    contacto: 'Entrega en el negocio',
    descripcion: 'Solicitud sintética de datos del cliente',
  };
}
/** @param {Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>} p @param {string} [c] */
export async function crearArco(p, c) {
  const cliente_id = c ?? (await padre(p)),
    entrada = await entradaArco(p, cliente_id);
  const r = await pedir('POST', rutaArco, p.token, entrada);
  assert.equal(r.status, 201, await r.clone().text());
  return { entrada, detalle: arcoDetalleSchema.parse(await r.json()), cliente_id };
}
