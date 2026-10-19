import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioContactos } from './repositorio-contactos.js';
import { ContactosCliente } from './contactos-cliente.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
});
const entrada = { nombre: 'Contacto sintético', telefono: '55 1234 5678', es_principal: false };
async function preparar() {
  const base = new BaseLocal(`prueba-contactos-ui-${crearId()}`, {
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
  const clientes = new RepositorioClientes(base, ambito.contexto);
  const cliente = await clientes.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    ambito,
    cliente,
    clientes,
    repo: new RepositorioContactos(base, ambito.contexto),
    contactos: new ContactosCliente(datos, acceso, cliente.id),
  };
}
it('crea, edita y elimina por el repositorio conservando teléfono, padre y dependencias', async () => {
  const { contactos, base, cliente } = await preparar();
  await contactos.guardar(entrada, null);
  const fila = (await contactos.listar()).filas[0];
  if (!fila) throw new Error('Falta contacto.');
  expect(fila.datos.telefono).toBe('+525512345678');
  expect(fila.datos.cliente_id).toBe(cliente.id);
  await contactos.guardar({ ...entrada, nombre: 'Contacto editado' }, fila);
  const editada = (await contactos.listar()).filas[0];
  if (!editada) throw new Error('Falta contacto.');
  expect(editada.datos.nombre).toBe('Contacto editado');
  expect(editada.pendiente).toBe(true);
  await contactos.borrar(editada);
  expect((await contactos.listar()).filas).toEqual([]);
  expect((await base.outbox.toArray()).map((op) => op.tipo)).toEqual([
    'cliente.crear',
    'contacto.crear',
    'contacto.actualizar',
    'contacto.eliminar',
  ]);
});
it('pagina 52 contactos y excluye otro padre y empresa', async () => {
  const { contactos, clientes, repo, cliente, base } = await preparar();
  for (let i = 0; i < 52; i++)
    await repo.crear(cliente.id, { ...entrada, nombre: `Contacto ${i}` });
  const otro = await clientes.crear({ tipo: 'persona', nombre: 'Otro cliente', ciclo: 'cliente' });
  await repo.crear(otro.id, entrada);
  const primera = await contactos.listar();
  const segunda = await contactos.listar(primera.siguiente);
  expect([primera.filas.length, segunda.filas.length]).toEqual([50, 2]);
  expect(segunda.siguiente).toBeNull();
  expect(new Set([...primera.filas, ...segunda.filas].map((f) => f.datos.id)).size).toBe(52);
  const original = await base.entidad('contacto').toCollection().first();
  if (!original) throw new Error('Falta contacto.');
  await base.entidad('contacto').put({ ...original, empresa_id: crearId() });
  expect((await contactos.listar()).filas).toEqual(primera.filas);
});
it('no permite modificar un contacto de otro cliente mediante una ficha prestada', async () => {
  const { contactos, clientes, datos, acceso, base } = await preparar();
  const otro = await clientes.crear({ tipo: 'persona', nombre: 'Otro cliente', ciclo: 'cliente' });
  const ajenos = new ContactosCliente(datos, acceso, otro.id);
  await ajenos.guardar(entrada, null);
  const prestada = (await ajenos.listar()).filas[0];
  if (!prestada) throw new Error('Falta contacto.');
  const cantidad = await base.outbox.count();
  await expect(contactos.guardar(entrada, prestada)).rejects.toThrow('El contacto cambió');
  await expect(contactos.borrar(prestada)).rejects.toThrow('El contacto cambió');
  expect(await base.outbox.count()).toBe(cantidad);
});
it('rechaza revisión obsoleta sin perder la edición actual', async () => {
  const { contactos, repo, base } = await preparar();
  await contactos.guardar(entrada, null);
  const fila = (await contactos.listar()).filas[0];
  if (!fila) throw new Error('Falta contacto.');
  await repo.editar(fila.datos.id, { version: 1, nombre: 'Edición vigente' }, fila.revision);
  const cantidad = await base.outbox.count();
  await expect(contactos.guardar(entrada, fila)).rejects.toThrow('El contacto cambió');
  expect(await base.outbox.count()).toBe(cantidad);
  expect((await contactos.listar()).filas[0]?.datos.nombre).toBe('Edición vigente');
});
it('caja no consulta relaciones completas y el alcance propio se revalida por padre', async () => {
  const { contactos, acceso, perfil, suscripcion, clientes, cliente } = await preparar();
  perfil.membresia.rol = 'caja_almacen';
  acceso.confirmar(perfil, suscripcion);
  await expect(contactos.listar()).rejects.toThrow();
  perfil.membresia.rol = 'vendedor';
  perfil.permisos = [
    { clave: 'clientes.ver', alcance: 'propios' },
    { clave: 'clientes.editar', alcance: 'propios' },
  ];
  acceso.confirmar(perfil, suscripcion);
  await clientes.editar(cliente.id, { version: 1, responsable_id: crearId() }, 1);
  await expect(contactos.listar()).rejects.toThrow();
  await expect(contactos.guardar(entrada, null)).rejects.toThrow('No tienes permiso');
});
it('revocar escritura y retirar contexto impide guardar sin otra operación pendiente', async () => {
  const { contactos, acceso, perfil, suscripcion, base, datos } = await preparar();
  suscripcion.modo = 'lectura';
  acceso.confirmar(perfil, suscripcion);
  const cantidad = await base.outbox.count();
  await expect(contactos.guardar(entrada, null)).rejects.toThrow('Tu acceso cambió');
  expect(await base.outbox.count()).toBe(cantidad);
  await datos.limpiar();
  await expect(contactos.listar()).rejects.toThrow();
});
