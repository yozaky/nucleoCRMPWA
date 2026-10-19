import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { FichaClientes, accionesCliente } from './ficha-cliente.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
});
async function preparar() {
  const base = new BaseLocal(`prueba-ficha-${crearId()}`, {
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
  const repo = new RepositorioClientes(base, ambito.contexto);
  const fila = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente de ficha',
    ciclo: 'cliente',
    telefono: '55 1234 5678',
    whatsapp: '55 1234 5678',
    correo: 'privado@ejemplo.invalid',
    limite_credito: '10.01',
  });
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    repo,
    fila,
    lector: new FichaClientes(datos, acceso),
  };
}
it('construye tel y wa.me del contrato canónico sin enviar mensajes', async () => {
  const { lector, fila } = await preparar();
  const ficha = await lector.cargar(fila.id);
  expect(ficha?.pendiente).toBe(true);
  if (!ficha) throw new Error('Falta la ficha.');
  expect(accionesCliente(ficha)).toEqual({
    llamar: 'tel:+525512345678',
    whatsapp: 'https://wa.me/525512345678',
  });
});
it('oculta WhatsApp si el cliente no acepta contacto', async () => {
  const { repo, lector, fila } = await preparar();
  await repo.editar(fila.id, { version: 1, acepta_contacto: false }, 1);
  const ficha = await lector.cargar(fila.id);
  if (!ficha) throw new Error('Falta la ficha.');
  expect(accionesCliente(ficha).whatsapp).toBeNull();
});
it('caja recibe solo cuatro campos aunque haya una copia completa en caché', async () => {
  const { lector, acceso, perfil, suscripcion, fila } = await preparar();
  perfil.membresia.rol = 'caja_almacen';
  acceso.confirmar(perfil, suscripcion);
  const ficha = await lector.cargar(fila.id);
  expect(Object.keys(ficha?.datos ?? {}).sort()).toEqual([
    'id',
    'nombre',
    'saldo_cache',
    'telefono',
  ]);
  expect(JSON.stringify(ficha)).not.toContain('privado@ejemplo.invalid');
});
it('el alcance propio se comprueba de nuevo sobre el responsable actual', async () => {
  const { lector, acceso, perfil, suscripcion, repo, fila } = await preparar();
  perfil.permisos = [{ clave: 'clientes.ver', alcance: 'propios' }];
  acceso.confirmar(perfil, suscripcion);
  expect(await lector.cargar(fila.id)).not.toBeNull();
  await repo.editar(fila.id, { version: 1, responsable_id: crearId() }, 1);
  expect(await lector.cargar(fila.id)).toBeNull();
});
it('una ficha ajena, eliminada o bloqueada no se publica', async () => {
  const { base, lector, repo, fila } = await preparar();
  expect(await lector.cargar(crearId())).toBeNull();
  await base
    .entidad('cliente')
    .put({ ...fila, datos: { ...fila.datos, bloqueado_en: '2026-10-19T12:00:00Z' } });
  expect(await lector.cargar(fila.id)).toBeNull();
  await repo.borrar(fila.id, 1);
  expect(await lector.cargar(fila.id)).toBeNull();
});
it('revocar derechos o retirar el ámbito invalida un lector previamente abierto', async () => {
  const { lector, acceso, perfil, suscripcion, datos, fila } = await preparar();
  perfil.permisos = [];
  acceso.confirmar(perfil, suscripcion);
  await expect(lector.cargar(fila.id)).rejects.toThrow('El acceso a los clientes cambió');
  await datos.limpiar();
  expect(() => new FichaClientes(datos, acceso)).toThrow();
});
