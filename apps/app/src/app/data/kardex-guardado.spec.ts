import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, it, expect } from 'vitest';
import { crearId, movimientoKardexSchema } from 'shared';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import {
  KardexGuardado,
  PREFIJO_KARDEX_GUARDADO,
  type ConsultaKardexGuardado,
} from './kardex-guardado.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const base = new BaseLocal('kardex-guardado-' + crearId(), {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const s = crearAccesoDiseno().sesion();
  if (!s) throw new Error('Falta sesión.');
  const datos = new DatosSesion(base),
    ambito = await datos.preparar(s.perfil, s.suscripcion),
    cache = await KardexGuardado.abrir(datos, ambito);
  const fila = movimientoKardexSchema.parse({
      id: crearId(),
      empresa_id: s.perfil.empresa.id,
      creado_en: '2026-10-25T18:00:00Z',
      actualizado_en: '2026-10-25T18:00:00Z',
      creado_por: s.perfil.membresia.id,
      actualizado_por: null,
      version: 1,
      almacen_id: crearId(),
      producto_id: crearId(),
      tipo: 'entrada',
      cantidad: '0.001',
      costo_unitario: '2.01',
      motivo: 'Entrada sintética',
      ref_tipo: null,
      ref_id: null,
      ref_partida_id: null,
      revierte_a: null,
      ocurrio_en: '2026-10-25T18:00:00Z',
      existencia_resultante: '99999999999.999',
    }),
    q: ConsultaKardexGuardado = {
      tipo: 'lista',
      almacen_id: fila.almacen_id,
      producto_id: fila.producto_id,
      q: '',
      cursor: null,
    },
    pagina = { datos: [fila], siguiente_cursor: null };
  return { base, datos, ambito, cache, fila, q, pagina, ...s };
}
it('conserva la respuesta exacta y fecha por consulta, sin recalcular el acumulado ni crear operaciones', async () => {
  const p = await preparar(),
    fecha = await p.cache.guardar(p.q, p.pagina);
  expect(await p.cache.leer(p.q)).toEqual({ pagina: p.pagina, guardada_en: fecha });
  expect(await p.cache.leer({ ...p.q, q: 'otra búsqueda' })).toBeNull();
  const detalle: ConsultaKardexGuardado = { tipo: 'detalle', id: p.fila.id };
  await p.cache.guardar(detalle, p.pagina);
  expect((await p.cache.leer(detalle))?.pagina.datos[0]?.existencia_resultante).toBe(
    '99999999999.999',
  );
  expect(await p.base.outbox.count()).toBe(0);
  expect(await p.base.entidad('existencia').count()).toBe(0);
});
it('acota a diez consultas y conserva la recién escrita aun con fechas iguales', async () => {
  const p = await preparar();
  for (let n = 0; n < 12; n++) await p.cache.guardar({ ...p.q, q: 'Motivo ' + n }, p.pagina);
  expect(await p.base.meta.filter((m) => m.clave.startsWith(PREFIJO_KARDEX_GUARDADO)).count()).toBe(
    10,
  );
  expect(await p.cache.leer({ ...p.q, q: 'Motivo 11' })).not.toBeNull();
  expect(await p.cache.leer({ ...p.q, q: 'Motivo 0' })).toBeNull();
});
it('rechaza copias ajenas, orden incorrecto, otro detalle y campos privados', async () => {
  const p = await preparar();
  for (const campo of ['empresa_id', 'almacen_id', 'producto_id'] as const)
    expect(() =>
      p.cache.guardar(p.q, { ...p.pagina, datos: [{ ...p.fila, [campo]: crearId() }] }),
    ).toThrow('copia');
  expect(() => p.cache.guardar({ tipo: 'detalle', id: crearId() }, p.pagina)).toThrow('copia');
  expect(() => p.cache.guardar(p.q, { ...p.pagina, datos: [p.fila, p.fila] })).toThrow('copia');
  const privada = { ...p.fila, solicitud_hash: 'privada' };
  expect(() => p.cache.guardar(p.q, { ...p.pagina, datos: [privada] })).toThrow();
});
it('una huella anterior no puede leer ni volver a escribir tras retirar derechos', async () => {
  const p = await preparar();
  await p.cache.guardar(p.q, p.pagina);
  await p.datos.preparar(
    { ...p.perfil, permisos: p.perfil.permisos.filter((c) => c.clave !== 'costos.ver') },
    p.suscripcion,
  );
  expect(await p.base.meta.filter((m) => m.clave.startsWith(PREFIJO_KARDEX_GUARDADO)).count()).toBe(
    0,
  );
  await expect(p.cache.guardar(p.q, p.pagina)).rejects.toThrow('derechos');
  await expect(p.cache.leer(p.q)).rejects.toThrow('derechos');
});
it('una copia corrupta no se transforma en una página vacía', async () => {
  const p = await preparar();
  await p.cache.guardar(p.q, p.pagina);
  const f = await p.base.meta.filter((m) => m.clave.startsWith(PREFIJO_KARDEX_GUARDADO)).first();
  if (!f) throw new Error('Falta copia.');
  await p.base.meta.put({ ...f, valor: '{"pagina":null}' });
  await expect(p.cache.leer(p.q)).rejects.toThrow('copia');
});
