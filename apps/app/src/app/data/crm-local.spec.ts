import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, expect, it } from 'vitest';
import { crearId, notaSchema } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { CrmLocal } from './crm-local.js';
const bases: BaseLocal[] = [];
const originales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
  Object.assign(Dexie.dependencies, originales);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal(`crm-${crearId()}`, opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const s = acceso.sesion()!;
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(s.perfil, s.suscripcion);
  await base.meta.put({ clave: 'sync:entidades', valor: JSON.stringify(['nota', 'actividad']) });
  const cliente = await new RepositorioClientes(base, ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const comunes = {
    empresa_id: s.perfil.empresa.id,
    creado_en: '2026-10-20T10:00:00Z',
    actualizado_en: '2026-10-20T10:00:00Z',
    creado_por: s.perfil.membresia.id,
    actualizado_por: s.perfil.membresia.id,
    version: 1,
    eliminado_en: null,
  };
  const nota = notaSchema.parse({
    ...comunes,
    id: crearId(),
    cliente_id: cliente.id,
    oportunidad_id: null,
    autor_id: s.perfil.membresia.id,
    contenido: 'Texto <script>literal</script>',
    fijada: false,
  });
  await base.entidad('nota').put({
    empresa_id: nota.empresa_id,
    id: nota.id,
    datos: nota,
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  return { base, acceso, datos, cliente, nota, lector: new CrmLocal(datos, acceso) };
}
it('lee solo notas del padre, conserva texto literal y omite bajas', async () => {
  const p = await preparar();
  expect((await p.lector.listar('nota', p.cliente.id)).filas).toEqual([p.nota]);
  expect((await p.lector.listar('nota', p.cliente.id, p.nota.id)).filas).toEqual([]);
  await p.base
    .entidad('nota')
    .update([p.nota.empresa_id, p.nota.id], { eliminado_en: '2026-10-20T11:00:00Z' });
  expect((await p.lector.listar('nota', p.cliente.id)).filas).toEqual([]);
});
it('no entrega notas de padre bloqueado ni después de retirar derechos', async () => {
  const p = await preparar();
  await p.base
    .entidad('cliente')
    .where('[empresa_id+id]')
    .equals([p.nota.empresa_id, p.cliente.id])
    .modify((f) => {
      if ('bloqueado_en' in f.datos) f.datos.bloqueado_en = '2026-10-20T11:00:00Z';
    });
  await expect(p.lector.listar('nota', p.cliente.id)).rejects.toThrow('cliente');
  p.acceso.limpiar();
  await expect(p.lector.listar('nota', p.cliente.id)).rejects.toThrow('acceso');
});
it('rechaza un sobre con empresa distinta aunque su índice coincida', async () => {
  const p = await preparar();
  await p.base
    .entidad('nota')
    .where('[empresa_id+id]')
    .equals([p.nota.empresa_id, p.nota.id])
    .modify((f) => {
      f.datos.empresa_id = crearId();
    });
  await expect(p.lector.listar('nota', p.cliente.id)).rejects.toThrow('comprobar');
});
