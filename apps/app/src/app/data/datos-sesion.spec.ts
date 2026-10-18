import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
function preparar() {
  const base = new BaseLocal('prueba-datos-sesion', { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const acceso = crearAccesoDiseno().sesion();
  if (!acceso) throw new Error('Faltan datos sintéticos.');
  return { base, datos: new DatosSesion(base), ...structuredClone(acceso) };
}

it('abre la identidad comprobada y conserva la referencia del ámbito al renovar sin cambiar derechos', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const a = await datos.preparar(perfil, suscripcion);
  const repo = new RepositorioClientes(base, a.contexto);
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  suscripcion.limites.clientes.usado = '12';
  const b = await datos.preparar(perfil, suscripcion);
  expect(b).toBe(a);
  expect(datos.vigente(a)).toBe(true);
  expect(await repo.obtener(cliente.id)).toBeTruthy();
  expect(await datos.contarPendientes()).toBe(1);
});

it('no guarda perfil, correo, nombre ni credenciales dentro de la huella de derechos', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  await datos.preparar(perfil, suscripcion);
  const persistido = JSON.stringify(await base.meta.toArray());
  expect(persistido).not.toContain(perfil.usuario.correo);
  expect(persistido).not.toContain(perfil.usuario.nombre);
  expect(persistido).not.toContain('access_token');
  expect(persistido).not.toContain('refresh_token');
});

it.each(['rol', 'alcance', 'capacidad', 'limite', 'modo'] as const)(
  'un cambio de %s retira lecturas, conserva la cola e invalida el ámbito anterior',
  async (cambio) => {
    const { base, datos, perfil, suscripcion } = preparar();
    const a = await datos.preparar(perfil, suscripcion);
    const repo = new RepositorioClientes(base, a.contexto);
    const cliente = await repo.crear({
      tipo: 'persona',
      nombre: 'Cliente sintético',
      ciclo: 'cliente',
    });
    const cola = await base.outbox.toArray();
    await base.meta.put({ clave: 'sync:cursor', valor: 'anterior' });
    if (cambio === 'rol') perfil.membresia.rol = 'vendedor';
    if (cambio === 'alcance') perfil.membresia.alcance_datos = 'propios';
    if (cambio === 'capacidad') suscripcion.capacidades = [];
    if (cambio === 'limite') suscripcion.limites.clientes.maximo = 7;
    if (cambio === 'modo') suscripcion.modo = 'lectura';
    const b = await datos.preparar(perfil, suscripcion);
    expect(datos.vigente(a)).toBe(false);
    expect(datos.vigente(b)).toBe(true);
    expect(b.revision).toBeGreaterThan(a.revision);
    expect(await repo.obtener(cliente.id)).toBeUndefined();
    expect(await base.outbox.toArray()).toEqual(cola);
    expect(await base.meta.get('sync:cursor')).toBeUndefined();
  },
);

it('otra identidad no adopta ni borra la base previa sin cierre explícito', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const a = await datos.preparar(perfil, suscripcion);
  const repo = new RepositorioClientes(base, a.contexto);
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  perfil.usuario.id = crearId();
  await expect(datos.preparar(perfil, suscripcion)).rejects.toBeInstanceOf(ErrorContextoLocal);
  expect(await datos.contarPendientes()).toBe(1);
  expect(await base.entidad('cliente').count()).toBe(1);
  expect(datos.actual()).toBeNull();
});

it('el cierre invalida en memoria antes de esperar y borra datos, cola, contexto y marcas', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const a = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, a.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const limpiar = datos.limpiar();
  expect(datos.actual()).toBeNull();
  expect(datos.vigente(a)).toBe(false);
  await limpiar;
  for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
  const b = await datos.preparar(perfil, suscripcion);
  expect(b.contexto.epoca).not.toBe(a.contexto.epoca);
});

it('revocar inmediatamente después de pedir apertura impide publicar una sesión tardía', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const abrir = datos.preparar(perfil, suscripcion);
  const limpiar = datos.limpiar();
  await expect(abrir).rejects.toBeInstanceOf(ErrorContextoLocal);
  await limpiar;
  expect(datos.actual()).toBeNull();
  expect(await base.meta.count()).toBe(0);
});

it('la limpieza de seguridad elimina también un contexto persistido corrupto', async () => {
  const { base, datos } = preparar();
  await base.meta.put({ clave: 'contexto', valor: 'invalido-sintetico' });
  await datos.limpiar();
  expect(await base.meta.count()).toBe(0);
});

it('cuenta pendientes guardados aun sin abrir un ámbito de sesión', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const anterior = await new DatosSesion(base).preparar(perfil, suscripcion);
  await new RepositorioClientes(base, anterior.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  expect(datos.actual()).toBeNull();
  expect(await datos.contarPendientes()).toBe(1);
});

it('si falla el cambio de derechos no publica ámbito y revierte la retirada de lecturas', async () => {
  const { base, datos, perfil, suscripcion } = preparar();
  const anterior = await datos.preparar(perfil, suscripcion);
  await new RepositorioClientes(base, anterior.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const guardar = base.meta.put.bind(base.meta);
  vi.spyOn(base.meta, 'put').mockImplementation((valor) => {
    if (valor.clave === 'sync:acceso') throw new Error('Falla sintética de almacenamiento');
    return guardar(valor);
  });
  suscripcion.modo = 'lectura';
  await expect(datos.preparar(perfil, suscripcion)).rejects.toThrow();
  expect(datos.actual()).toBeNull();
  expect(await base.entidad('cliente').count()).toBe(1);
  expect(await base.outbox.count()).toBe(1);
});
