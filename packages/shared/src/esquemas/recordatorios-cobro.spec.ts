import { expect, it } from 'vitest';
import {
  configuracionCobranzaEntradaSchema,
  recordatoriosCobroConsultaSchema,
} from './recordatorios-cobro.js';
const base = {
  version: 1,
  dias_recordatorio: [-3, 0, 3, 7, 15],
  notificar_push: false,
  hora_aviso: '09:00:00',
};
it('admite calendario configurable y arreglo vacío para suspender avisos', () => {
  expect(configuracionCobranzaEntradaSchema.parse(base)).toEqual(base);
  expect(
    configuracionCobranzaEntradaSchema.parse({ ...base, dias_recordatorio: [] }).dias_recordatorio,
  ).toEqual([]);
});
it.each([
  { dias_recordatorio: [0, 0] },
  { dias_recordatorio: [366] },
  { dias_recordatorio: [-366] },
  { dias_recordatorio: Array.from({ length: 33 }, (_, n) => n) },
  { hora_aviso: '24:00:00' },
  { hora_aviso: '09:00' },
  { version: 0 },
  { empresa_id: 'ajena' },
])('rechaza configuración inválida %j', (cambio) => {
  expect(configuracionCobranzaEntradaSchema.safeParse({ ...base, ...cambio }).success).toBe(false);
});
it('valida fecha y cursor sin admitir empresa o contacto elegidos por el consumidor', () => {
  expect(recordatoriosCobroConsultaSchema.parse({ fecha: '2028-02-29' }).fecha).toBe('2028-02-29');
  for (const consulta of [
    { fecha: '2026-02-29' },
    { fecha: '0000-01-01' },
    { empresa_id: 'otra' },
    { limit: 51 },
  ])
    expect(recordatoriosCobroConsultaSchema.safeParse(consulta).success).toBe(false);
});
