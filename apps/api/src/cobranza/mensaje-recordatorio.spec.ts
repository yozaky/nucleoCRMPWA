import { expect, it } from '@jest/globals';
import { mensajeRecordatorio } from './mensaje-recordatorio.js';
const cliente = {
  nombre: 'Cliente sintético',
  acepta_contacto: true,
  bloqueado_en: null,
  anonimizado_en: null,
  eliminado_en: null,
  telefono: '+525555555555',
  whatsapp: null,
};
const nota = {
  estado: 'emitida',
  folio: 'NV-000001',
  saldo: '999999999999.99',
  fecha_vencimiento: '2026-10-25',
};
const plantilla = {
  activa: true,
  texto:
    '{{cliente}}, tu nota {{folio}} de {{empresa}} tiene saldo {{saldo}} y vence el {{vencimiento}}.',
  eliminado_en: null,
};
it('prepara la plantilla con centavos exactos y el enlace manual', () => {
  const r = mensajeRecordatorio(cliente, nota, 'Negocio sintético', plantilla);
  expect(r?.texto).toContain('$999,999,999,999.99');
  expect(r?.texto).toContain('25 oct 2026');
  expect(r?.enlace_whatsapp).toContain('https://wa.me/525555555555');
});
it('el recordatorio conserva la moneda de la nota', () => {
  const r = mensajeRecordatorio(
    cliente,
    { ...nota, saldo: '120.31', moneda: 'USD' },
    'Negocio',
    plantilla,
  );
  expect(r?.texto).toMatch(/USD\s+120\.31/);
});
it.each([
  { acepta_contacto: false },
  { bloqueado_en: new Date() },
  { anonimizado_en: new Date() },
  { eliminado_en: new Date() },
])('omite al cliente sin contacto vigente %j', (cambio) => {
  expect(mensajeRecordatorio({ ...cliente, ...cambio }, nota, 'Negocio', plantilla)).toBeNull();
});
it('omite notas pagadas, canceladas o con datos monetarios inválidos', () => {
  for (const cambio of [
    { saldo: '0.00' },
    { saldo: '-1.00' },
    { estado: 'cancelada' },
    { fecha_vencimiento: '2026-02-29' },
  ])
    expect(mensajeRecordatorio(cliente, { ...nota, ...cambio }, 'Negocio', plantilla)).toBeNull();
});
it('respeta desactivación y eliminación de plantilla y rechaza variables desconocidas', () => {
  for (const p of [
    null,
    { ...plantilla, activa: false },
    { ...plantilla, eliminado_en: new Date() },
    { ...plantilla, texto: '{{secreto}}' },
    { ...plantilla, texto: 'x'.repeat(10001) },
  ])
    expect(mensajeRecordatorio(cliente, nota, 'Negocio', p)).toBeNull();
});
it('sin teléfono válido conserva texto y nunca fabrica un contacto', () => {
  expect(
    mensajeRecordatorio({ ...cliente, telefono: 'inválido' }, nota, 'Negocio', plantilla)
      ?.enlace_whatsapp,
  ).toBeNull();
  expect(
    mensajeRecordatorio({ ...cliente, telefono: null }, nota, 'Negocio', plantilla)?.texto,
  ).toContain('NV-000001');
});
