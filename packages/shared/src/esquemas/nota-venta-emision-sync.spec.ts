import { expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { notaVentaEmitirOperacionSyncSchema } from './nota-venta-sync.js';
const comando = () => ({
  op_id: crearId(),
  entidad: 'nota_venta',
  entidad_id: crearId(),
  tipo: 'nota_venta.emitir',
  base_version: 3,
  datos: {},
  creada_en: '2026-10-25T12:00:00Z',
});
it('la emisión conserva identidad y revisión sin recibir importes', () => {
  const e = comando();
  expect(notaVentaEmitirOperacionSyncSchema.parse(e)).toEqual(e);
});
it.each([null, 0, -1, 1.5, '1', 2147483648])('rechaza revisión inválida %s', (base_version) => {
  expect(notaVentaEmitirOperacionSyncSchema.safeParse({ ...comando(), base_version }).success).toBe(
    false,
  );
});
it.each([
  { saldo: '1.00' },
  { total: '1.00' },
  { estado: 'emitida' },
  { clave: crearId() },
  { captura: {} },
])('no acepta cambios de negocio: %o', (datos) => {
  expect(notaVentaEmitirOperacionSyncSchema.safeParse({ ...comando(), datos }).success).toBe(false);
});
it('rechaza otra acción y campos de sesión', () => {
  expect(
    notaVentaEmitirOperacionSyncSchema.safeParse({ ...comando(), tipo: 'nota_venta.cancelar' })
      .success,
  ).toBe(false);
  expect(
    notaVentaEmitirOperacionSyncSchema.safeParse({ ...comando(), empresa_id: crearId() }).success,
  ).toBe(false);
});
