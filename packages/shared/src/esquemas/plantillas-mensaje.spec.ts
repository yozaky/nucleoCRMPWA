import { expect, it } from 'vitest';
import {
  renderizarPlantilla,
  textoPlantillaValido,
  plantillaCrearSchema,
  plantillaActualizarSchema,
} from './plantillas-mensaje.js';
it('plantillas: solo variables conocidas y llaves completas', () => {
  for (const t of ['{{constructor}}', '{{cliente', '{{cliente}} }}', '{{cliente.nombre}}'])
    expect(textoPlantillaValido(t)).toBe(false);
  expect(textoPlantillaValido('{{ cliente }} de {{empresa}}')).toBe(true);
});
it('plantillas: reemplaza en una sola pasada y no ejecuta contenido del cliente', () => {
  expect(
    renderizarPlantilla('{{cliente}} {{empresa}}', { cliente: '{{saldo}}', empresa: 'Negocio' }),
  ).toBe('{{saldo}} Negocio');
  expect(
    renderizarPlantilla('{{folio}} {{saldo}} {{vencimiento}}', {
      folio: 'NV-000001',
      saldo: '$0.01',
      vencimiento: '20 oct 2026',
    }),
  ).toBe('NV-000001 $0.01 20 oct 2026');
});
it('plantillas: datos faltantes y expansión excesiva fallan', () => {
  expect(() => renderizarPlantilla('{{saldo}}', { cliente: 'Cliente' })).toThrow();
  expect(() =>
    renderizarPlantilla('{{cliente}}'.repeat(100), { cliente: 'X'.repeat(200) }),
  ).toThrow();
});
it('plantillas: configuración y versión con campos cerrados', () => {
  const e = { clave: 'seguimiento', canal: 'correo', texto: '{{cliente}}', activa: true };
  expect(plantillaCrearSchema.safeParse(e).success).toBe(true);
  expect(plantillaCrearSchema.safeParse({ ...e, texto: '{{otro}}' }).success).toBe(false);
  for (const x of [
    { version: 1 },
    { version: 1, clave: 'cobro' },
    { version: 1, canal: 'whatsapp' },
    { version: 0, texto: 'Mensaje' },
  ])
    expect(plantillaActualizarSchema.safeParse(x).success).toBe(false);
});
