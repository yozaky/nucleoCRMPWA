import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import { ListaClientes, type ConsultaClientes } from './lista-clientes.js';
import { RepositorioClientes } from './repositorio-clientes.js';

const bases: BaseLocal[] = [];
const originales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, originales);
});
const consulta: ConsultaClientes = { busqueda: '', ciclo: '', orden: 'nombre-asc', despues: null };
async function preparar(cantidad = 1) {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal(`prueba-lista-${crearId()}`, opciones);
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  const repo = new RepositorioClientes(base, contexto);
  const modelo = await repo.crear({
    tipo: 'persona',
    nombre: 'Modelo sintético',
    ciclo: 'cliente',
  });
  await base.entidad('cliente').clear();
  const filas = Array.from({ length: cantidad }, (_, i) => {
    const id = crearId();
    return {
      ...modelo,
      id,
      datos: { ...modelo.datos, id, nombre: `Cliente ${i}`, saldo_cache: i % 2 ? '0.02' : '0.01' },
    };
  });
  await base.entidad('cliente').bulkPut(filas);
  return { base, contexto, repo, filas, lista: new ListaClientes(base, contexto) };
}

it('pagina todos los clientes en orden natural sin duplicar ni perder empates de saldo', async () => {
  const { lista } = await preparar(123);
  for (const orden of ['nombre-asc', 'nombre-desc', 'saldo-asc', 'saldo-desc'] as const) {
    const a = await lista.listar({ ...consulta, orden });
    const b = await lista.listar({ ...consulta, orden, despues: a.siguiente });
    const c = await lista.listar({ ...consulta, orden, despues: b.siguiente });
    expect([a.filas.length, b.filas.length, c.filas.length]).toEqual([50, 50, 23]);
    expect(new Set([...a.filas, ...b.filas, ...c.filas].map((f) => f.id)).size).toBe(123);
    expect(c.siguiente).toBeNull();
    expect(a.total).toBe(123);
    if (orden === 'nombre-asc')
      expect(a.filas.slice(0, 3).map((f) => f.nombre)).toEqual([
        'Cliente 0',
        'Cliente 1',
        'Cliente 2',
      ]);
    if (orden === 'saldo-desc') expect(a.filas[0]?.saldo).toBe('0.02');
    if (orden === 'saldo-asc') expect(a.filas[0]?.saldo).toBe('0.01');
  }
});

it('busca fuera de la primera página por nombre sin acentos, teléfono y etapa', async () => {
  const { base, lista, filas } = await preparar(80);
  const ultima = filas.at(-1);
  if (!ultima) throw new Error('Falta el cliente sintético.');
  await base.entidad('cliente').put({
    ...ultima,
    datos: {
      ...ultima.datos,
      nombre: 'Ángela López',
      telefono: '+525512345678',
      ciclo: 'prospecto',
    },
  });
  expect(
    (await lista.listar({ ...consulta, busqueda: 'lopez angela', ciclo: 'prospecto' })).filas[0]
      ?.id,
  ).toBe(ultima.id);
  expect((await lista.listar({ ...consulta, busqueda: '(55) 1234-5678' })).total).toBe(1);
  expect((await lista.listar({ ...consulta, busqueda: 'angela', ciclo: 'cliente' })).total).toBe(0);
  expect((await lista.listar({ ...consulta, busqueda: 'inexistente' })).filas).toEqual([]);
});

it('conserva saldo negativo exacto y solo proyecta nombre, teléfono y saldo de caja', async () => {
  const { base, lista, filas, contexto } = await preparar();
  const id = filas[0]!.id;
  await base.entidad('cliente').put({
    empresa_id: contexto.empresa_id,
    id,
    datos: { id, nombre: 'Consulta sintética', telefono: null, saldo_cache: '-0.01' },
    revision_local: 0,
    version_servidor: 1,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  expect((await lista.listar(consulta)).filas).toEqual([
    {
      id,
      nombre: 'Consulta sintética',
      telefono: null,
      saldo: '-0.01',
      ciclo: null,
      pendiente: false,
      responsable_id: null,
    },
  ]);
});

it('excluye otra empresa, bajas, bloqueados y clientes anonimizados', async () => {
  const { base, lista, filas } = await preparar(5);
  const [a, b, c, d, e] = filas;
  if (!a || !b || !c || !d || !e) throw new Error('Faltan clientes de prueba.');
  await base.entidad('cliente').bulkPut([
    { ...a, empresa_id: crearId() },
    { ...b, eliminado_en: '2026-10-19T12:00:00Z' },
    { ...c, datos: { ...c.datos, bloqueado_en: '2026-10-19T12:00:00Z' } },
    { ...d, datos: { ...d.datos, anonimizado_en: '2026-10-19T12:00:00Z' } },
  ]);
  await base.entidad('cliente').delete([a.empresa_id, a.id]);
  expect((await lista.listar(consulta)).filas.map((f) => f.id)).toEqual([e.id]);
});

it('rechaza contexto retirado y una consulta cuya sesión deja de estar vigente', async () => {
  const { base, contexto, lista } = await preparar();
  const revocada = new ListaClientes(base, contexto, () => false);
  await expect(revocada.listar(consulta)).rejects.toThrow('El acceso a los clientes cambió.');
  await base.meta.delete('contexto');
  await expect(lista.listar(consulta)).rejects.toBeInstanceOf(ErrorContextoLocal);
});

it('actualiza la consulta viva al guardar sin red y deja de emitir al retirarla', async () => {
  const { repo, lista } = await preparar(0);
  const recibir = vi.fn();
  const error = vi.fn();
  const retirar = lista.observar(consulta, recibir, error);
  await vi.waitFor(() => expect(recibir).toHaveBeenCalledTimes(1));
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sin red', ciclo: 'prospecto' });
  await vi.waitFor(() => expect(recibir.mock.lastCall?.[0].filas[0]?.pendiente).toBe(true));
  retirar();
  const anteriores = recibir.mock.calls.length;
  await repo.crear({ tipo: 'persona', nombre: 'Otro cliente sin red', ciclo: 'cliente' });
  expect(recibir).toHaveBeenCalledTimes(anteriores);
  expect(error).not.toHaveBeenCalled();
});
