import assert from 'node:assert/strict';
import { crearId, notaVentaDetalleSchema } from '../packages/shared/dist/index.js';
import { origen } from './auth-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
/** @typedef {Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>} Contexto */
/** @param {Contexto} p @param {string} c @param {string} monto @param {string} fecha */
export async function nota(p, c, monto = '100.01', fecha = '2026-10-24') {
  const r = await pedir('POST', 'notas-venta', p.token, {
    cliente_id: c,
    fecha_emision: fecha,
    condicion_pago: 'contado',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'Servicio',
        cantidad: '1',
        precio_unitario: monto,
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0',
        exento: true,
      },
    ],
  });
  assert.equal(r.status, 201, await r.clone().text());
  const d = notaVentaDetalleSchema.parse(await r.json());
  const emision = await fetch(
    `${origen.replace(/\/auth$/, '')}/notas-venta/${d.nota_venta.id}/emitir`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${p.token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': crearId(),
      },
      body: JSON.stringify({ version: d.nota_venta.version }),
    },
  );
  assert.equal(emision.status, 200, await emision.clone().text());
  return notaVentaDetalleSchema.parse(await emision.json()).nota_venta;
}
/** @param {Contexto} p @param {unknown} e @param {string|undefined} clave */
export function pagar(p, e, clave = crearId()) {
  return fetch(`${origen.replace(/\/auth$/, '')}/pagos`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${p.token}`,
      'Content-Type': 'application/json',
      ...(clave ? { 'Idempotency-Key': clave } : {}),
    },
    body: JSON.stringify(e),
  });
}
/** @param {string} c @param {Partial<import('../packages/shared/dist/index.js').PagoRegistrarEntrada>} cambios */
export function entrada(c, cambios = {}) {
  const { moneda, ...resto } = cambios;
  return {
    cliente_id: c,
    monto: '40.01',
    fecha_pago: '2026-10-24',
    metodo_clave: 'efectivo',
    referencia: null,
    comprobante_archivo_id: null,
    aplicaciones: [],
    ...resto,
    ...(moneda ? { moneda } : {}),
  };
}
