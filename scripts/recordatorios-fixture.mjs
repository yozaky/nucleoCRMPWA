import { createRequire } from 'node:module';
import { app } from './auth-fixture.mjs';
import { iniciar, padre } from './crm-fixture.mjs';
import { nota } from './pagos-fixture.mjs';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/cobranza/generar-recordatorios.service.js')} */
const { GenerarRecordatoriosService } = req('./dist/cobranza/generar-recordatorios.service.js');
export const reloj = new Date('2026-10-25T18:00:00Z');
export const generador = () => app.get(GenerarRecordatoriosService);
/** @param {string[]} fechas */
export async function preparar(fechas = ['2026-10-25']) {
  const p = await iniciar(),
    c = await padre(p),
    notas = [];
  for (const fecha of fechas) notas.push(await nota(p, c, '100.01', fecha));
  return { p, c, notas };
}
/** @param {Awaited<ReturnType<typeof iniciar>>} p @param {string} [cursor] */
export function generar(p, cursor) {
  return generador().procesar(
    { empresa_id: p.cuenta.id, fecha: '2026-10-25', ...(cursor ? { cursor } : {}) },
    reloj,
  );
}
