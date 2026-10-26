import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId, type PanelResumen } from 'shared';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { DescargasLocales } from './descargas-locales.js';
import { PanelGuardado } from './panel-guardado.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const base = new BaseLocal('panel-' + crearId(), { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const sesion = crearAccesoDiseno().sesion();
  if (!sesion) throw new Error('Falta sesión sintética.');
  const datos = new DatosSesion(base),
    ambito = await datos.preparar(sesion.perfil, sesion.suscripcion),
    cache = await PanelGuardado.abrir(datos, ambito);
  const resumen: PanelResumen = {
    generado_en: '2026-10-26T12:00:00Z',
    vigente_hasta: '2026-10-26T12:02:00Z',
    fecha_corte: '2026-10-26',
    zona_horaria: sesion.perfil.empresa.zona_horaria,
    alcance: 'todos',
    periodo: {
      inicio_mes: '2026-10-01',
      inicio_mes_anterior: '2026-09-01',
      fin_mes_anterior: '2026-09-30',
    },
    ventas: null,
    cobranza: { pendiente: '10.01', vencida: '0.01' },
    cotizaciones: null,
    inventario: null,
    tareas: null,
  };
  return { base, datos, ambito, cache, resumen, ...sesion };
}
it('conserva centavos y fecha exactos sin operaciones ni escrituras de dinero', async () => {
  const p = await preparar(),
    fecha = await p.cache.guardar(p.resumen);
  expect(await p.cache.leer()).toEqual({ resumen: p.resumen, guardada_en: fecha });
  expect(await p.base.outbox.count()).toBe(0);
  expect(await p.base.entidad('pago').count()).toBe(0);
});
it('no reemplaza una respuesta más reciente por otra tardía', async () => {
  const p = await preparar();
  await p.cache.guardar({
    ...p.resumen,
    generado_en: '2026-10-26T12:01:00Z',
    vigente_hasta: '2026-10-26T12:03:00Z',
  });
  await p.cache.guardar(p.resumen);
  expect((await p.cache.leer())?.resumen.generado_en).toBe('2026-10-26T12:01:00Z');
});
it('retirar lecturas elimina la copia e impide volver a guardarla con una instancia anterior', async () => {
  const p = await preparar();
  await p.cache.guardar(p.resumen);
  await new DescargasLocales(p.base, p.ambito.contexto).retirarLecturas();
  await expect(p.cache.guardar(p.resumen)).rejects.toThrow();
  await expect(p.cache.leer()).rejects.toThrow();
  expect(await (await PanelGuardado.abrir(p.datos, p.ambito)).leer()).toBeNull();
});
it('retirar el permiso bloquea lectura y escritura de la copia anterior', async () => {
  const p = await preparar();
  await p.cache.guardar(p.resumen);
  const ambito = await p.datos.preparar(
    { ...p.perfil, permisos: p.perfil.permisos.filter((v) => v.clave !== 'panel.ver') },
    p.suscripcion,
  );
  await expect(p.cache.leer()).rejects.toThrow();
  await expect(PanelGuardado.abrir(p.datos, ambito)).rejects.toThrow();
});
it('el retiro del panel invalida respuestas anteriores y una instancia vieja no borra la nueva copia', async () => {
  const p = await preparar();
  await p.cache.guardar(p.resumen);
  await p.cache.retirar();
  await expect(p.cache.guardar(p.resumen)).rejects.toThrow();
  const nueva = await PanelGuardado.abrir(p.datos, p.ambito);
  expect(await nueva.leer()).toBeNull();
  await nueva.guardar(p.resumen);
  await p.cache.retirar();
  expect((await nueva.leer())?.resumen).toEqual(p.resumen);
});
it('cerrar la sesión invalida la instancia, aun si otra cuenta usa el mismo navegador', async () => {
  const p = await preparar();
  await p.cache.guardar(p.resumen);
  await p.datos.limpiar();
  await expect(p.cache.leer()).rejects.toThrow();
  const empresa = crearId();
  const ambito = await p.datos.preparar(
    {
      ...p.perfil,
      usuario: { ...p.perfil.usuario, id: crearId() },
      empresa: { ...p.perfil.empresa, id: empresa },
      membresia: { ...p.perfil.membresia, id: crearId() },
    },
    { ...p.suscripcion, suscripcion: { ...p.suscripcion.suscripcion, empresa_id: empresa } },
  );
  expect(await (await PanelGuardado.abrir(p.datos, ambito)).leer()).toBeNull();
});
it('rechaza otro alcance, zona, datos corruptos y campos privados', async () => {
  const p = await preparar();
  await expect(p.cache.guardar({ ...p.resumen, alcance: 'propios' })).rejects.toThrow();
  await expect(p.cache.guardar({ ...p.resumen, zona_horaria: 'UTC' })).rejects.toThrow();
  expect(() => p.cache.guardar({ ...p.resumen, cliente_nombre: 'Dato ajeno' })).toThrow();
  await p.base.meta.put({ clave: 'panel:resumen', valor: 'incorrecto' });
  await expect(p.cache.leer()).rejects.toThrow();
  await p.cache.guardar(p.resumen);
  expect((await p.cache.leer())?.resumen).toEqual(p.resumen);
});
