import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, it, expect, vi } from 'vitest';
import { crearId } from 'shared';
import { BaseLocal } from './base-local.js';
import { IntencionPago } from './intencion-pago.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const base = new BaseLocal('intento-' + crearId(), { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  const entrada = {
    cliente_id: crearId(),
    monto: '10.01',
    fecha_pago: '2026-10-24',
    metodo_clave: 'efectivo' as const,
    referencia: null,
    comprobante_archivo_id: null,
    aplicaciones: [],
  };
  return { base, contexto, entrada, intenciones: new IntencionPago(base, contexto) };
}
it('recupera la misma clave y captura ante dos preparaciones concurrentes', async () => {
  const p = await preparar();
  const [a, b] = await Promise.all([
    p.intenciones.preparar(p.entrada),
    p.intenciones.preparar(p.entrada),
  ]);
  expect(a).toEqual(b);
  expect(await new IntencionPago(p.base, p.contexto).leer()).toEqual(a);
  expect(await p.base.outbox.count()).toBe(0);
});
it('corregir conserva la clave y terminar es idempotente entre dos pestañas', async () => {
  const p = await preparar(),
    a = await p.intenciones.preparar(p.entrada);
  const b = await p.intenciones.corregir(a.clave, { ...p.entrada, monto: '20.02' });
  expect(b.clave).toBe(a.clave);
  expect((await new IntencionPago(p.base, p.contexto).leer())?.entrada.monto).toBe('20.02');
  await p.intenciones.terminar(a.clave);
  await p.intenciones.terminar(a.clave);
  expect(await p.intenciones.leer()).toBeNull();
});
it('no reemplaza otro cobro ni limpia una clave distinta', async () => {
  const p = await preparar(),
    a = await p.intenciones.preparar(p.entrada);
  await expect(p.intenciones.preparar({ ...p.entrada, monto: '10.02' })).rejects.toThrow(
    'otro intento',
  );
  await expect(p.intenciones.terminar(crearId())).rejects.toThrow('cambió');
  expect(await p.intenciones.leer()).toEqual(a);
  await p.intenciones.terminar(a.clave);
  expect(await p.intenciones.leer()).toBeNull();
});
it('un fallo de almacenamiento no deja un intento parcial', async () => {
  const p = await preparar();
  vi.spyOn(p.base.meta, 'add').mockRejectedValueOnce(new Error('Sin espacio'));
  await expect(p.intenciones.preparar(p.entrada)).rejects.toThrow('Sin espacio');
  expect(await p.intenciones.leer()).toBeNull();
});
it('cerrar sesión elimina el intento y una respuesta de la cuenta anterior no toca la nueva', async () => {
  const p = await preparar(),
    a = await p.intenciones.preparar(p.entrada);
  await p.base.cerrarSesion();
  const nuevo = await p.base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  const siguiente = new IntencionPago(p.base, nuevo),
    b = await siguiente.preparar({ ...p.entrada, cliente_id: crearId() });
  await expect(p.intenciones.terminar(a.clave)).rejects.toThrow('otra sesión');
  expect(await siguiente.leer()).toEqual(b);
});
