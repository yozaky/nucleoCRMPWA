import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId, pipelineEtapaSchema } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';
import { ColaSync } from './cola-sync.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const base = new BaseLocal(`crm-escritura-${crearId()}`, {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const sesion = acceso.sesion()!;
  const datos = new DatosSesion(base);
  const { contexto } = await datos.preparar(sesion.perfil, sesion.suscripcion);
  const padre = await new RepositorioClientes(base, contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const comunes = {
    empresa_id: contexto.empresa_id,
    version: 1,
    creado_en: '2026-10-20T10:00:00Z',
    actualizado_en: '2026-10-20T10:00:00Z',
    creado_por: contexto.membresia_id,
    actualizado_por: contexto.membresia_id,
    eliminado_en: null,
  };
  const etapa = pipelineEtapaSchema.parse({
    ...comunes,
    id: crearId(),
    nombre: 'Contacto',
    orden: 0,
    probabilidad: 10,
    tipo: 'abierta',
  });
  await base.entidad('pipeline_etapa').put({
    empresa_id: contexto.empresa_id,
    id: etapa.id,
    datos: etapa,
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  return {
    base,
    datos,
    contexto,
    acceso,
    sesion,
    padre,
    etapa,
    comunes,
    reglas: new ReglasCrmLocales(base, contexto),
    cola: new ColaSync(base, contexto),
  };
}
it('valida referencias al cliente pendiente y rechaza padres cruzados o bloqueados', async () => {
  const p = await preparar();
  expect(await p.reglas.referencias('crm.tareas', p.padre.id)).toEqual([
    { entidad: 'cliente', id: p.padre.id },
  ]);
  await expect(p.reglas.referencias('crm.tareas', crearId())).rejects.toThrow();
  await p.base
    .entidad('cliente')
    .put({ ...p.padre, datos: { ...p.padre.datos, bloqueado_en: new Date().toISOString() } });
  await expect(p.reglas.referencias('crm.tareas', p.padre.id)).rejects.toThrow();
});
it('no permite capturar con plan básico, permiso retirado, huella distinta o sesión cerrada', async () => {
  for (const variante of ['plan', 'permiso', 'huella', 'cerrada']) {
    const p = await preparar();
    if (variante === 'plan')
      await p.datos.preparar(p.sesion.perfil, { ...p.sesion.suscripcion, capacidades: ['crm'] });
    if (variante === 'permiso')
      await p.datos.preparar({ ...p.sesion.perfil, permisos: [] }, p.sesion.suscripcion);
    if (variante === 'huella') await p.base.meta.put({ clave: 'sync:acceso', valor: 'cambiada' });
    if (variante === 'cerrada') await p.datos.limpiar();
    await expect(p.reglas.autorizar('crm.tareas')).rejects.toThrow();
  }
});
it('intersecta alcance propio del cliente y conserva la identidad de las etapas', async () => {
  const p = await preparar();
  expect((await p.reglas.etapa(p.etapa.id)).tipo).toBe('abierta');
  await expect(p.reglas.etapa(crearId())).rejects.toThrow();
  await p.datos.preparar(
    {
      ...p.sesion.perfil,
      permisos: p.sesion.perfil.permisos.map((v) => ({ ...v, alcance: 'propios' })),
    },
    p.sesion.suscripcion,
  );
  await p.base
    .entidad('cliente')
    .put({ ...p.padre, datos: { ...p.padre.datos, responsable_id: crearId() } });
  await expect(p.reglas.autorizar('clientes.editar', p.padre.id)).rejects.toThrow();
});
