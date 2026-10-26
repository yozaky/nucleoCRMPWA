import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId, TEXTOS_AVISO, type AvisoBandeja } from 'shared';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { AvisosGuardados } from './avisos-guardados.js';
import { DescargasLocales } from './descargas-locales.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
it('un acuse retira otra página dañada y conserva la lectura confirmada', async () => {
  const p = await preparar(),
    t = await p.cache.iniciar('todas', null);
  await p.cache.guardar('todas', null, p.lista, t);
  await p.base.meta.put({ clave: 'avisos:pagina:no_leidas:recientes', valor: 'incorrecto' });
  await p.cache.adoptarLectura({ ...p.aviso, version: 2, leida_en: new Date().toISOString() });
  expect((await p.cache.leer('todas', null))?.lista.datos[0]?.leida_en).toBeTruthy();
  expect(await p.cache.leer('no_leidas', null)).toBeNull();
});
async function preparar() {
  const base = new BaseLocal('avisos-' + crearId(), { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const sesion = crearAccesoDiseno().sesion();
  if (!sesion) throw new Error('Falta sesión sintética.');
  const datos = new DatosSesion(base),
    ambito = await datos.preparar(sesion.perfil, sesion.suscripcion),
    cache = await AvisosGuardados.abrir(datos, ambito);
  const aviso: AvisoBandeja = {
    id: crearId(),
    version: 1,
    tipo: 'sistema',
    creado_en: new Date().toISOString(),
    leida_en: null,
    ...TEXTOS_AVISO.sistema,
  };
  const lista = { datos: [aviso], siguiente_cursor: null };
  return { base, datos, ambito, cache, aviso, lista, ...sesion };
}
it('conserva páginas, fecha y contenido genérico sin modificar el outbox', async () => {
  const p = await preparar(),
    ticket = await p.cache.iniciar('todas', null);
  await p.cache.guardar('todas', null, p.lista, ticket);
  expect((await p.cache.leer('todas', null))?.lista).toEqual(p.lista);
  expect(await p.cache.leer('no_leidas', null)).toBeNull();
  expect(await p.base.outbox.count()).toBe(0);
  expect((await p.cache.leer('todas', null))?.guardada_en).toBeTruthy();
});
it('una respuesta tardía no reemplaza la consulta más reciente', async () => {
  const p = await preparar(),
    viejo = await p.cache.iniciar('todas', null),
    nuevo = await p.cache.iniciar('todas', null);
  expect(await p.cache.guardar('todas', null, p.lista, nuevo)).toBe(true);
  expect(await p.cache.guardar('todas', null, { datos: [], siguiente_cursor: null }, viejo)).toBe(
    false,
  );
  expect((await p.cache.leer('todas', null))?.lista).toEqual(p.lista);
});
it('el acuse de lectura actualiza todas las páginas e invalida respuestas previas', async () => {
  const p = await preparar();
  for (const estado of ['todas', 'no_leidas'] as const) {
    const t = await p.cache.iniciar(estado, null);
    await p.cache.guardar(estado, null, p.lista, t);
  }
  const t = await p.cache.iniciar('todas', null),
    aviso = { ...p.aviso, version: 2, leida_en: new Date().toISOString() };
  await p.cache.adoptarLectura(aviso);
  expect(await p.cache.guardar('todas', null, p.lista, t)).toBe(false);
  expect((await p.cache.leer('todas', null))?.lista.datos[0]).toEqual(aviso);
  expect((await p.cache.leer('no_leidas', null))?.lista.datos).toEqual([]);
});
it('retiro elimina páginas e impide guardarlas desde una instancia anterior', async () => {
  const p = await preparar(),
    t = await p.cache.iniciar('todas', null);
  await p.cache.guardar('todas', null, p.lista, t);
  await new DescargasLocales(p.base, p.ambito.contexto).retirarLecturas();
  await expect(p.cache.guardar('todas', null, p.lista, t)).rejects.toThrow();
  const nueva = await AvisosGuardados.abrir(p.datos, p.ambito);
  expect(await nueva.leer('todas', null)).toBeNull();
  const actual = await nueva.iniciar('todas', null);
  await nueva.guardar('todas', null, p.lista, actual);
  await p.cache.retirar();
  expect((await nueva.leer('todas', null))?.lista).toEqual(p.lista);
});
it('cerrar sesión y cambiar de cuenta invalida todas las páginas', async () => {
  const p = await preparar(),
    t = await p.cache.iniciar('todas', null);
  await p.cache.guardar('todas', null, p.lista, t);
  await p.datos.limpiar();
  await expect(p.cache.leer('todas', null)).rejects.toThrow();
});
it('el modo de exportación retira el acceso personal a la bandeja', async () => {
  const p = await preparar();
  const ambito = await p.datos.preparar(p.perfil, { ...p.suscripcion, modo: 'exportacion' });
  await expect(p.cache.leer('todas', null)).rejects.toThrow();
  await expect(AvisosGuardados.abrir(p.datos, ambito)).rejects.toThrow();
});
it('limita a diez páginas y rechaza datos corruptos o privados', async () => {
  const p = await preparar();
  for (let i = 0; i < 12; i++) {
    const c = crearId(),
      t = await p.cache.iniciar('todas', c);
    await p.cache.guardar('todas', c, p.lista, t);
  }
  expect(await p.base.meta.filter((m) => m.clave.startsWith('avisos:pagina:')).count()).toBe(10);
  const t = await p.cache.iniciar('todas', null);
  expect(() => p.cache.guardar('todas', null, { ...p.lista, usuario_id: crearId() }, t)).toThrow();
  await p.base.meta.put({ clave: 'avisos:pagina:todas:recientes', valor: 'incorrecto' });
  await expect(p.cache.leer('todas', null)).rejects.toThrow();
  await p.cache.guardar('todas', null, p.lista, t);
  expect((await p.cache.leer('todas', null))?.lista).toEqual(p.lista);
});
