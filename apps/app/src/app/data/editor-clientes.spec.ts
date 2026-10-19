import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { EditorClientes } from './editor-clientes.js';
import { RepositorioClientes } from './repositorio-clientes.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
const entrada = {
  tipo: 'persona',
  nombre: 'Cliente sintético',
  ciclo: 'cliente',
  limite_credito: '1500.50',
  telefono: '55 1234 5678',
};
async function preparar() {
  const base = new BaseLocal(`prueba-editor-${crearId()}`, {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const sesion = acceso.sesion();
  if (!sesion) throw new Error('Faltan datos sintéticos.');
  const { perfil, suscripcion } = structuredClone(sesion);
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(perfil, suscripcion);
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    ambito,
    editor: new EditorClientes(datos, acceso),
    repo: new RepositorioClientes(base, ambito.contexto),
  };
}
it('crea en local con teléfono canónico, centavos y actor de la sesión', async () => {
  const { base, editor, perfil } = await preparar();
  const fila = await editor.guardar(entrada, null);
  expect(fila.datos).toMatchObject({
    telefono: '+525512345678',
    limite_credito: '1500.50',
    responsable_id: perfil.membresia.id,
  });
  const op = (await base.outbox.toArray())[0];
  expect(op?.tipo).toBe('cliente.crear');
  expect(op?.datos).not.toHaveProperty('empresa_id');
});
it('editar conserva campos fiscales ajenos al formulario y encadena la revisión local', async () => {
  const { base, repo, editor } = await preparar();
  const fila = await repo.crear({ ...entrada, cp_fiscal: '00123' });
  const anterior = await editor.cargar(fila.id);
  const editada = await editor.guardar({ ...entrada, nombre: 'Cliente editado' }, anterior);
  expect(editada.datos).toMatchObject({
    cp_fiscal: '00123',
    nombre: 'Cliente editado',
    version: 1,
  });
  expect(editada.revision_local).toBe(2);
  const ops = await base.outbox.toArray();
  expect(ops[1]?.depende_de).toBe(ops[0]?.op_id);
  expect(ops[1]?.datos).not.toHaveProperty('cp_fiscal');
});
it.each(['revision', 'version'] as const)(
  'rechaza una edición si cambia la %s sin añadir otra operación',
  async (cambio) => {
    const { base, repo, editor, ambito } = await preparar();
    const fila = await repo.crear(entrada);
    const anterior = await editor.cargar(fila.id);
    if (cambio === 'revision')
      await repo.editar(fila.id, { version: 1, nombre: 'Otra captura' }, 1);
    else
      await base
        .entidad('cliente')
        .put({ ...fila, datos: { ...fila.datos, version: 2 }, version_servidor: 2 });
    const cantidad = await base.outbox.count();
    await expect(editor.guardar(entrada, anterior)).rejects.toThrow('El cliente cambió');
    expect(await base.outbox.count()).toBe(cantidad);
    expect(
      (await base.entidad('cliente').get([ambito.contexto.empresa_id, fila.id]))?.datos.nombre,
    ).not.toBe('Cambio perdido');
  },
);
it('vendedor con alcance propio no edita clientes ajenos y todos permite la edición', async () => {
  const { acceso, perfil, suscripcion, editor, repo } = await preparar();
  const ajeno = await repo.crear({ ...entrada, responsable_id: crearId() });
  perfil.membresia.rol = 'vendedor';
  perfil.permisos = [{ clave: 'clientes.editar', alcance: 'propios' }];
  acceso.confirmar(perfil, suscripcion);
  await expect(editor.cargar(ajeno.id)).rejects.toThrow('No tienes permiso');
  perfil.permisos = [{ clave: 'clientes.editar', alcance: 'todos' }];
  acceso.confirmar(perfil, suscripcion);
  expect((await editor.cargar(ajeno.id)).datos.id).toBe(ajeno.id);
});
it.each(['permiso', 'modo', 'capacidad'] as const)(
  'un cambio de %s impide guardar con un editor previamente autorizado',
  async (cambio) => {
    const { acceso, perfil, suscripcion, editor, base } = await preparar();
    if (cambio === 'permiso') perfil.permisos = [];
    if (cambio === 'modo') suscripcion.modo = 'lectura';
    if (cambio === 'capacidad') suscripcion.capacidades = [];
    acceso.confirmar(perfil, suscripcion);
    await expect(editor.guardar(entrada, null)).rejects.toThrow('Tu acceso cambió');
    expect(await base.outbox.count()).toBe(0);
  },
);
it('un ámbito retirado no escribe aunque la identidad y los permisos coincidan', async () => {
  const { datos, acceso, editor, base } = await preparar();
  await datos.limpiar();
  await expect(editor.guardar(entrada, null)).rejects.toThrow('Tu acceso cambió');
  expect(() => new EditorClientes(datos, acceso)).toThrow();
  expect(await base.outbox.count()).toBe(0);
});
it('un fallo de la cola revierte también el cliente', async () => {
  const { base, editor } = await preparar();
  vi.spyOn(base.outbox, 'add').mockRejectedValueOnce(new Error('Fallo sintético de cola.'));
  await expect(editor.guardar(entrada, null)).rejects.toThrow('Fallo sintético');
  expect(await base.entidad('cliente').count()).toBe(0);
  expect(await base.outbox.count()).toBe(0);
});
