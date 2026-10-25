import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, it, expect, vi } from 'vitest';
import { crearId, type InventarioComando } from 'shared';
import { BaseLocal } from './base-local.js';
import { IntencionInventario } from './intencion-inventario.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const base = new BaseLocal('intencion-inventario-' + crearId(), {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  const comando: InventarioComando = {
    tipo: 'entrada',
    entrada: {
      almacen_id: crearId(),
      producto_id: crearId(),
      cantidad: '0.001',
      costo_unitario: '2.01',
      motivo: 'Entrada sintética',
    },
  };
  return { base, contexto, comando, intentos: new IntencionInventario(base, contexto) };
}
it('dos pestañas conservan captura y clave, incluida recarga, sin outbox ni stock', async () => {
  const p = await preparar(),
    [a, b] = await Promise.all([p.intentos.preparar(p.comando), p.intentos.preparar(p.comando)]);
  expect(a).toEqual(b);
  expect(await new IntencionInventario(p.base, p.contexto).leer()).toEqual(a);
  expect(await p.base.outbox.count()).toBe(0);
  expect(await p.base.entidad('existencia').count()).toBe(0);
});
it('la corrección conserva la clave y no puede retirar un intento distinto', async () => {
  const p = await preparar(),
    a = await p.intentos.preparar(p.comando),
    comando: InventarioComando = {
      tipo: 'ajuste',
      entrada: {
        almacen_id: crearId(),
        producto_id: crearId(),
        cantidad_final: '0',
        motivo: 'Conteo corregido',
      },
    };
  await expect(p.intentos.preparar(comando)).rejects.toThrow('otra captura');
  const b = await p.intentos.corregir(a.clave, comando);
  expect(b.clave).toBe(a.clave);
  expect((await p.intentos.leer())?.comando).toEqual(comando);
  await expect(p.intentos.terminar(crearId())).rejects.toThrow('cambió');
  await p.intentos.terminar(a.clave);
  await p.intentos.terminar(a.clave);
  expect(await p.intentos.leer()).toBeNull();
});
it('un fallo de almacenamiento no prepara una captura parcial', async () => {
  const p = await preparar();
  vi.spyOn(p.base.meta, 'add').mockRejectedValueOnce(new Error('Sin espacio'));
  await expect(p.intentos.preparar(p.comando)).rejects.toThrow('Sin espacio');
  expect(await p.intentos.leer()).toBeNull();
});
it('cerrar sesión retira el intento y ninguna respuesta anterior toca otro contexto', async () => {
  const p = await preparar(),
    a = await p.intentos.preparar(p.comando);
  await p.base.cerrarSesion();
  const contexto = await p.base.iniciar({
      usuario_id: crearId(),
      empresa_id: crearId(),
      membresia_id: crearId(),
    }),
    nuevo = new IntencionInventario(p.base, contexto),
    b = await nuevo.preparar(p.comando);
  await expect(p.intentos.terminar(a.clave)).rejects.toThrow('otra sesión');
  await expect(p.intentos.corregir(a.clave, p.comando)).rejects.toThrow('otra sesión');
  expect(await nuevo.leer()).toEqual(b);
});
it('una captura corrupta nunca se sustituye ni se elimina en silencio', async () => {
  const p = await preparar();
  await p.base.meta.put({
    clave: 'inventario:intencion',
    valor: '{"clave":"inválida","comando":{}}',
  });
  await expect(p.intentos.leer()).rejects.toThrow();
  await expect(p.intentos.preparar(p.comando)).rejects.toThrow();
  expect(await p.base.meta.get('inventario:intencion')).toBeDefined();
});
