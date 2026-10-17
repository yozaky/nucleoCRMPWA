import {
  DestroyRef,
  EnvironmentInjector,
  createEnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, clienteSchema, syncPushEntradaSchema } from 'shared';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { Dexie } from 'dexie';
import { consultaLocal } from './consulta-local.js';
import { ErrorEscrituraLocal, RepositorioLocal } from './repositorio-local.js';

const bases: BaseLocal[] = [];
const inyectores: EnvironmentInjector[] = [];
const dependenciasIniciales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const inyector of inyectores.splice(0)) inyector.destroy();
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, dependenciasIniciales);
  TestBed.resetTestingModule();
});
const entrada = { tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'prospecto' };
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  // liveQuery consulta también las dependencias globales de Dexie antes de ejecutar.
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('prueba-repositorios', opciones);
  bases.push(base);
  const identidad = { usuario_id: crearId(), empresa_id: crearId(), membresia_id: crearId() };
  const contexto = await base.iniciar(identidad);
  return { base, contexto, opciones, repo: new RepositorioClientes(base, contexto) };
}
function destruccion() {
  const inyector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  inyectores.push(inyector);
  return { inyector, ref: inyector.get(DestroyRef) };
}

it('crea un cliente validado y una operación pendiente sin datos de identidad en el envío', async () => {
  const { base, repo, contexto } = await preparar();
  const fila = await repo.crear({ ...entrada, whatsapp: '55 1234 5678', responsable_id: null });
  expect(clienteSchema.parse(fila.datos)).toMatchObject({
    whatsapp: '+525512345678',
    dias_credito: 0,
    saldo_cache: '0.00',
    responsable_id: null,
    empresa_id: contexto.empresa_id,
    creado_por: contexto.membresia_id,
  });
  expect(fila).toMatchObject({
    estado_sync: 'pendiente',
    version_servidor: null,
    revision_local: 1,
  });
  const [op] = await base.outbox.toArray();
  expect(op).toMatchObject({
    tipo: 'cliente.crear',
    entidad_id: fila.id,
    base_version: null,
    estado: 'pendiente',
    intentos: 0,
    depende_de: null,
    orden: 1,
    datos: { whatsapp: '+525512345678' },
  });
  if (!op) throw new Error('Falta la operación.');
  const { op_id, tipo, entidad, entidad_id, base_version, datos, creada_en } = op;
  const sobre = { op_id, tipo, entidad, entidad_id, base_version, datos, creada_en };
  expect(syncPushEntradaSchema.safeParse({ operaciones: [sobre] }).success).toBe(true);
  expect(sobre.datos).not.toHaveProperty('empresa_id');
  expect(await repo.obtener(fila.id)).toEqual(fila);
});

it('encadena crear, editar y borrar sin mutar operaciones previas ni inventar versiones oficiales', async () => {
  const { base, repo } = await preparar();
  const original = await repo.crear(entrada);
  const editada = await repo.editar(original.id, { nombre: 'Nombre corregido', version: 1 }, 1);
  expect(editada.revision_local).toBe(2);
  expect(editada.datos.version).toBe(1);
  await repo.borrar(original.id, 2);
  expect(await repo.obtener(original.id)).toBeUndefined();
  expect(await repo.listar()).toEqual([]);
  const cola = await base.outbox.toArray();
  expect(cola.map((op) => op.tipo)).toEqual([
    'cliente.crear',
    'cliente.actualizar',
    'cliente.eliminar',
  ]);
  expect(cola.map((op) => op.base_version)).toEqual([null, null, null]);
  expect(cola.map((op) => op.revision_local)).toEqual([1, 2, 3]);
  expect(cola.map((op) => op.depende_de)).toEqual([null, cola[0]?.op_id, cola[1]?.op_id]);
  expect(cola[0]?.datos['nombre']).toBe(entrada.nombre);
  expect(cola[1]?.datos).toEqual({ nombre: 'Nombre corregido' });
  expect(cola[2]?.datos).toEqual({});
  const borrada = await base.entidad('cliente').get([original.empresa_id, original.id]);
  expect(borrada?.datos.eliminado_en).toBeTruthy();
  expect(borrada?.estado_sync).toBe('pendiente');
  await expect(
    repo.editar(original.id, { nombre: 'Resucitar', version: 1 }, 3),
  ).rejects.toBeInstanceOf(ErrorEscrituraLocal);
  expect(await base.outbox.count()).toBe(3);
});

it('conserva centavos y la versión del servidor al editar un registro descargado', async () => {
  const { base, repo, contexto } = await preparar();
  const local = await repo.crear(entrada);
  await base.outbox.clear();
  const datos = { ...local.datos, version: 7, saldo_cache: '-0.01' };
  await base
    .entidad('cliente')
    .put({ ...local, datos, version_servidor: 7, estado_sync: 'sincronizado' });
  const editada = await repo.editar(local.id, { version: 7, limite_credito: '999999999999.99' }, 1);
  expect(editada.datos).toMatchObject({
    version: 7,
    saldo_cache: '-0.01',
    limite_credito: '999999999999.99',
  });
  expect(editada.version_servidor).toBe(7);
  expect((await base.outbox.toArray())[0]?.base_version).toBe(7);
  await expect(repo.editar(local.id, { version: 6, nombre: 'Viejo' }, 2)).rejects.toBeInstanceOf(
    ErrorEscrituraLocal,
  );
  expect((await base.entidad('cliente').get([contexto.empresa_id, local.id]))?.revision_local).toBe(
    2,
  );
});

it('revierte el registro si falla la cola por un op_id repetido', async () => {
  const { base, repo, contexto } = await preparar();
  const original = await repo.crear(entrada);
  const [op] = await base.outbox.toArray();
  if (!op) throw new Error('Falta la operación.');
  const repetido = new RepositorioClientes(base, contexto, { generarId: () => op.op_id });
  await expect(
    repetido.editar(original.id, { nombre: 'No guardar', version: 1 }, 1),
  ).rejects.toMatchObject({ name: 'ConstraintError' });
  expect(await repo.obtener(original.id)).toEqual(original);
  expect(await base.outbox.toArray()).toEqual([op]);
});

it('serializa dos ediciones concurrentes y rechaza la revisión local obsoleta', async () => {
  const { base, repo, contexto, opciones } = await preparar();
  const original = await repo.crear(entrada);
  const otraBase = new BaseLocal(base.name, opciones);
  bases.push(otraBase);
  await otraBase.iniciar(contexto);
  const otraConexion = new RepositorioClientes(otraBase, contexto);
  const resultados = await Promise.allSettled([
    repo.editar(original.id, { nombre: 'Primera', version: 1 }, 1),
    otraConexion.editar(original.id, { nombre: 'Segunda', version: 1 }, 1),
  ]);
  expect(resultados.filter((resultado) => resultado.status === 'fulfilled')).toHaveLength(1);
  const rechazada = resultados.find((resultado) => resultado.status === 'rejected');
  expect(rechazada?.status === 'rejected' && rechazada.reason).toBeInstanceOf(ErrorEscrituraLocal);
  expect(await base.outbox.count()).toBe(2);
  expect((await repo.obtener(original.id))?.revision_local).toBe(2);
});

it('conserva causalidad aunque el reloj retroceda entre cambios', async () => {
  const { base, contexto } = await preparar();
  let fecha = new Date('2026-10-17T12:00:00Z');
  const repo = new RepositorioClientes(base, contexto, { reloj: () => fecha });
  const fila = await repo.crear(entrada);
  fecha = new Date('2026-10-16T12:00:00Z');
  await repo.editar(fila.id, { version: 1, nombre: 'Después' }, 1);
  const cola = await base.outbox.toArray();
  expect(cola[1]?.orden).toBe(2);
  expect(cola[1]?.depende_de).toBe(cola[0]?.op_id);
  expect(String(cola[1]?.creada_en) < String(cola[0]?.creada_en)).toBe(true);
});

it('rechaza entradas desconocidas, números decimales y escrituras vacías sin cambiar la cola', async () => {
  const { base, repo } = await preparar();
  expect(() => repo.crear({ ...entrada, empresa_id: crearId() })).toThrow();
  expect(() => repo.crear({ ...entrada, limite_credito: 0.1 })).toThrow();
  const fila = await repo.crear({ ...entrada, correo: undefined });
  expect(() => repo.editar(fila.id, { version: 1, saldo_cache: '100.00' }, 1)).toThrow();
  expect(() => repo.editar(fila.id, { version: 1, nombre: undefined }, 1)).toThrow();
  expect(await base.outbox.count()).toBe(1);
});

it('aísla lecturas por empresa incluso con el mismo id y bloquea referencias de una sesión limpiada', async () => {
  const { base, repo, contexto } = await preparar();
  const fila = await repo.crear(entrada);
  const ajena = crearId();
  await base.entidad('cliente').put({
    ...fila,
    empresa_id: ajena,
    datos: { ...fila.datos, empresa_id: ajena, nombre: 'Empresa ajena' },
  });
  expect((await repo.listar()).map((dato) => dato.datos.nombre)).toEqual([entrada.nombre]);
  await base.limpiar(contexto);
  await base.iniciar({ ...contexto, empresa_id: ajena });
  await expect(repo.listar()).rejects.toBeInstanceOf(ErrorContextoLocal);
  await expect(repo.crear(entrada)).rejects.toBeInstanceOf(ErrorContextoLocal);
  expect(await base.outbox.count()).toBe(0);
});

it('pagina como máximo 50 filas, sin repetir el cursor ni mostrar borrados', async () => {
  const { repo } = await preparar();
  const filas = await Promise.all(
    Array.from({ length: 53 }, (_, indice) =>
      repo.crear({ ...entrada, nombre: `Cliente sintético ${indice}` }),
    ),
  );
  const borrada = filas[0];
  if (!borrada) throw new Error('Falta el cliente.');
  await repo.borrar(borrada.id, 1);
  const primera = await repo.listar();
  expect(primera).toHaveLength(50);
  const ultimo = primera.at(-1);
  if (!ultimo) throw new Error('Falta el cursor.');
  const segunda = await repo.listar({ despues_de: ultimo.id });
  expect(segunda).toHaveLength(2);
  expect(new Set([...primera, ...segunda].map((fila) => fila.id)).size).toBe(52);
  await expect(repo.listar({ limite: 51 })).rejects.toThrow();
});

it('lee catálogos globales dentro del ámbito descargado sin modificar su contrato', async () => {
  const { base, contexto } = await preparar();
  const datos = { id: crearId(), nombre: 'Pieza sintética', abreviatura: 'pza', clave_sat: 'H87' };
  await base.entidad('unidad_medida').put({
    empresa_id: contexto.empresa_id,
    id: datos.id,
    datos,
    version_servidor: null,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  const repo = new RepositorioLocal(base, contexto, 'unidad_medida');
  expect((await repo.listar())[0]?.datos).toEqual(datos);
});

it('actualiza signals con liveQuery y retira cada suscripción al destruir su componente', async () => {
  const { repo } = await preparar();
  const primera = destruccion();
  const segunda = destruccion();
  const lista = repo.observarLista({}, primera.ref);
  const activa = repo.observarLista({}, segunda.ref);
  expect(lista.cargando()).toBe(true);
  await vi.waitFor(() => expect(lista.cargando()).toBe(false));
  const fila = await repo.crear(entrada);
  const detalle = repo.observar(fila.id, segunda.ref);
  await vi.waitFor(() => expect(lista.datos()).toHaveLength(1));
  await repo.editar(fila.id, { version: 1, nombre: 'Reactivo' }, 1);
  await vi.waitFor(() => expect(detalle.datos()?.datos.nombre).toBe('Reactivo'));
  primera.inyector.destroy();
  inyectores.splice(inyectores.indexOf(primera.inyector), 1);
  expect(lista.datos()).toEqual([]);
  await repo.borrar(fila.id, 2);
  await vi.waitFor(() => expect(activa.datos()).toEqual([]));
  expect(lista.datos()).toEqual([]);
  await vi.waitFor(() => expect(detalle.datos()).toBeUndefined());
});

it('retira datos visibles y muestra un error seguro al invalidarse el contexto observado', async () => {
  const { base, repo, contexto } = await preparar();
  const vista = repo.observarLista({}, destruccion().ref);
  await repo.crear(entrada);
  await vi.waitFor(() => expect(vista.datos()).toHaveLength(1));
  await base.limpiar(contexto);
  await vi.waitFor(() => expect(vista.error()).toContain('Vuelve a abrir la pantalla'));
  expect(vista.datos()).toEqual([]);
  expect(vista.cargando()).toBe(false);
});

it('migra conservando registro, cola y secuencia al reabrir otra conexión', async () => {
  const { base, repo, contexto, opciones } = await preparar();
  const fila = await repo.crear(entrada);
  base.close();
  const reabierta = new BaseLocal(base.name, opciones);
  bases.push(reabierta);
  // Esquema futuro solo de prueba: nunca reiniciar la cola para migrar.
  reabierta.version(2).stores({ meta: 'clave, valor' });
  const nuevoContexto = await reabierta.iniciar(contexto);
  const nuevo = new RepositorioClientes(reabierta, nuevoContexto);
  expect(await nuevo.obtener(fila.id)).toEqual(fila);
  await nuevo.editar(fila.id, { version: 1, nombre: 'Persistido' }, 1);
  expect((await reabierta.outbox.toArray()).map((op) => op.orden)).toEqual([1, 2]);
});

it('revierte una creación completa si no puede guardar su operación', async () => {
  const { base, repo, contexto } = await preparar();
  const anterior = await repo.crear(entrada);
  const op = (await base.outbox.toArray())[0];
  if (!op) throw new Error('Falta la operación.');
  const nuevoId = crearId();
  let llamadas = 0;
  const repetido = new RepositorioClientes(base, contexto, {
    generarId: () => (llamadas++ === 0 ? nuevoId : op.op_id),
  });
  await expect(repetido.crear(entrada)).rejects.toMatchObject({ name: 'ConstraintError' });
  expect(await repo.obtener(nuevoId)).toBeUndefined();
  expect(await repo.listar()).toEqual([anterior]);
  expect(await base.outbox.count()).toBe(1);
});

it('muestra el fallo de una consulta sin reflejar información privada en el error', async () => {
  await preparar();
  const { inyector } = destruccion();
  const vista = runInInjectionContext(inyector, () =>
    consultaLocal(async () => {
      throw new Error('contenido privado sintético');
    }, [] as string[]),
  );
  await vi.waitFor(() => expect(vista.error()).toContain('Vuelve a abrir la pantalla'));
  expect(vista.error()).not.toContain('privado');
  expect(vista.datos()).toEqual([]);
});

it('avisa de almacenamiento ausente sin dejar una carga indefinida', async () => {
  Reflect.deleteProperty(Dexie.dependencies, 'indexedDB');
  const consultar = vi.fn(async () => [] as string[]);
  const vista = consultaLocal(consultar, [] as string[], destruccion().ref);
  expect(vista.cargando()).toBe(false);
  expect(vista.error()).toContain('almacenamiento local no está disponible');
  expect(consultar).not.toHaveBeenCalled();
});
