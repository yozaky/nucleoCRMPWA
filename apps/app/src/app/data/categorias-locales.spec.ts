import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId, categoriaProductoSchema } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { CategoriasLocales } from './categorias-locales.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const b = new BaseLocal(`categorias-${crearId()}`, { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(b);
  const acceso = crearAccesoDiseno();
  const s = acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  const datos = new DatosSesion(b);
  await datos.preparar(s.perfil, s.suscripcion);
  const c = categoriaProductoSchema.parse({
    id: crearId(),
    empresa_id: s.perfil.empresa.id,
    nombre: 'Café',
    padre_id: null,
    version: 1,
    creado_en: '2026-10-19T00:00:00Z',
    actualizado_en: '2026-10-19T00:00:00Z',
    creado_por: null,
    actualizado_por: null,
    eliminado_en: null,
  });
  const fila = {
    empresa_id: c.empresa_id,
    id: c.id,
    datos: c,
    revision_local: 1,
    version_servidor: 1,
    estado_sync: 'sincronizado' as const,
    eliminado_en: null,
  };
  await b.entidad('categoria_producto').put(fila);
  return { b, acceso, s, datos, c, fila, lector: new CategoriasLocales(datos, acceso) };
}
it('lee solo empresa propia y categorías vigentes, sin cola ni permiso para mover', async () => {
  const t = await preparar();
  await t.b.entidad('categoria_producto').put({ ...t.fila, id: crearId(), empresa_id: crearId() });
  const perfil = structuredClone(t.s.perfil);
  perfil.permisos = perfil.permisos.filter((p) => p.clave !== 'inventario.mover');
  t.acceso.confirmar(perfil, { ...t.s.suscripcion, modo: 'lectura' });
  expect((await t.lector.listar()).map((c) => c.id)).toEqual([t.c.id]);
  expect(await t.b.outbox.count()).toBe(0);
  await t.b
    .entidad('categoria_producto')
    .update([t.c.empresa_id, t.c.id], { eliminado_en: '2026-10-19T01:00:00Z' });
  expect(await t.lector.listar()).toEqual([]);
});
it('rechaza contrato incongruente y acceso retirado', async () => {
  const t = await preparar();
  await t.b
    .entidad('categoria_producto')
    .update([t.c.empresa_id, t.c.id], { datos: { ...t.c, empresa_id: crearId() } });
  await expect(t.lector.listar()).rejects.toThrow('comprobar');
  t.acceso.limpiar();
  await expect(t.lector.listar()).rejects.toThrow('acceso');
});
