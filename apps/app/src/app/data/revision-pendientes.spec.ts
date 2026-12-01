import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { BaseLocal } from './base-local.js';
import { ColaSync } from './cola-sync.js';
import { DatosSesion } from './datos-sesion.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import type { IncidenciaSync } from './modelos-locales.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RevisionPendientes } from './revision-pendientes.js';

const bases: BaseLocal[] = [];
const dependencias = { ...Dexie.dependencies };
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, dependencias);
});
async function preparar(
  incidencia: IncidenciaSync = {
    tipo: 'transitorio',
    code: 'SIN_CONEXION',
    detail: 'Falla sintética.',
  },
) {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('prueba-revision', opciones);
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  await new RepositorioClientes(base, contexto).crear({
    tipo: 'persona',
    nombre: 'Propuesta privada sintética',
    ciclo: 'cliente',
  });
  const primera = (await base.outbox.toArray())[0];
  if (!primera?.orden) throw new Error('Falta la operación sintética.');
  const op = {
    ...primera,
    orden: primera.orden,
    estado: 'error' as const,
    intentos: 4,
    incidencia,
  };
  await base.outbox.put(op);
  const control = { vigente: true };
  const revision = new RevisionPendientes(base, contexto, () => control.vigente);
  return { base, contexto, op, control, revision };
}

it('solo entrega resumen seguro, sin propuesta, identidad ni detalle arbitrario del servidor', async () => {
  const { revision } = await preparar({
    tipo: 'rechazo',
    code: 'LIMITE_DEL_PLAN',
    detail: 'Detalle privado sintético',
    limite: 'clientes',
    usado: 30,
    maximo: 30,
  });
  const pagina = await revision.listar();
  expect(pagina.filas).toHaveLength(1);
  expect(pagina.filas[0]).toMatchObject({
    titulo: 'Crear cliente',
    reintentable: true,
    requiereNuevaClave: true,
  });
  expect(pagina.filas[0]?.motivo).toContain('Uso: 30. Máximo: 30.');
  const serializada = JSON.stringify(pagina);
  expect(serializada).not.toContain('Propuesta privada');
  expect(serializada).not.toContain('Detalle privado');
  expect(serializada).not.toContain('empresa_id');
  expect(serializada).not.toContain('datos');
});

it('reenlaza el rechazo y las dependencias cuando el acceso actual admite una nueva captura', async () => {
  const { base, contexto, op, revision } = await preparar({
    tipo: 'rechazo',
    code: 'LIMITE_DEL_PLAN',
    detail: 'Cupo sintético agotado.',
    limite: 'clientes',
    usado: 30,
    maximo: 30,
  });
  const datos = crearAccesoDiseno().sesion();
  if (!datos) throw new Error('Falta el acceso sintético.');
  const perfil = {
    ...datos.perfil,
    usuario: { ...datos.perfil.usuario, id: contexto.usuario_id },
    empresa: { ...datos.perfil.empresa, id: contexto.empresa_id },
    membresia: { ...datos.perfil.membresia, id: contexto.membresia_id },
  };
  const sesion = new DatosSesion(base);
  const suscripcion = {
    ...datos.suscripcion,
    suscripcion: { ...datos.suscripcion.suscripcion, empresa_id: contexto.empresa_id },
  };
  await sesion.preparar({ ...perfil, permisos: [] }, suscripcion);
  expect(await revision.reintentar(op.orden, op.op_id, true)).toBe(false);
  await sesion.preparar(perfil, suscripcion);
  expect(await revision.reintentar(op.orden, op.op_id)).toBe(false);
  const { incidencia, ...copia } = op;
  expect(incidencia?.tipo).toBe('rechazo');
  const dependiente = await base.outbox.add({
    ...copia,
    orden: op.orden + 1,
    op_id: crearId(),
    estado: 'pendiente',
    depende_de: op.op_id,
  });
  expect(await revision.reintentar(op.orden, op.op_id, true)).toBe(true);
  const nueva = await base.outbox.get(op.orden);
  expect(nueva?.op_id).not.toBe(op.op_id);
  expect(nueva).toMatchObject({ reemplaza_op_id: op.op_id, estado: 'pendiente', datos: op.datos });
  expect((await base.outbox.get(dependiente))?.depende_de).toBe(nueva?.op_id);
  expect((await new ColaSync(base, contexto).preparar())?.operaciones).toMatchObject([
    { op_id: nueva?.op_id, reemplaza_op_id: op.op_id, datos: op.datos },
  ]);
});

it('pagina por orden con máximo de 50 y excluye otras empresas y estados', async () => {
  const { base, revision, op } = await preparar();
  const { orden: _orden, ...plantilla } = op;
  expect(_orden).toBeGreaterThan(0);
  await base.outbox.bulkAdd(
    Array.from({ length: 51 }, () => ({ ...plantilla, op_id: crearId(), entidad_id: crearId() })),
  );
  await base.outbox.add({ ...plantilla, empresa_id: crearId(), op_id: crearId() });
  await base.outbox.add({ ...plantilla, estado: 'pendiente', op_id: crearId() });
  const primera = await revision.listar();
  expect(primera.filas).toHaveLength(50);
  expect(primera.siguiente).not.toBeNull();
  const segunda = await revision.listar(primera.siguiente ?? 0);
  expect(segunda.filas).toHaveLength(2);
  expect(segunda.siguiente).toBeNull();
  expect(new Set([...primera.filas, ...segunda.filas].map((fila) => fila.op_id)).size).toBe(52);
  await expect(revision.listar(-1)).rejects.toThrow('Cursor');
});

it('reintenta una sola vez sin cambiar id, contenido, orden, revisión ni dependencias', async () => {
  const { base, revision, op } = await preparar();
  const resultados = await Promise.all([
    revision.reintentar(op.orden, op.op_id),
    revision.reintentar(op.orden, op.op_id),
  ]);
  expect(resultados.sort()).toEqual([false, true]);
  const { incidencia: _incidencia, ...antes } = op;
  expect(_incidencia?.tipo).toBe('transitorio');
  expect(await base.outbox.get(op.orden)).toEqual({ ...antes, intentos: 0, estado: 'pendiente' });
});

it.each<IncidenciaSync>([
  { tipo: 'conflicto', code: 'VERSION_CONFLICT', detail: 'Conflicto sintético.' },
  { tipo: 'rechazo', code: 'SIN_PERMISO', detail: 'Rechazo sintético.' },
  { tipo: 'rechazo', code: 'VALIDACION', detail: 'Datos inválidos sintéticos.' },
])('no vuelve a enviar rechazos o conflictos: $code', async (incidencia) => {
  const { revision, base, op } = await preparar(incidencia);
  expect((await revision.listar()).filas[0]?.reintentable).toBe(false);
  expect(await revision.reintentar(op.orden, op.op_id)).toBe(false);
  expect(await base.outbox.get(op.orden)).toEqual(op);
});

it('rechaza otro op_id, un comprobante activo y un ámbito retirado', async () => {
  const { revision, base, control, op } = await preparar();
  expect(await revision.reintentar(op.orden, crearId())).toBe(false);
  await base.meta.put({ clave: 'sync:envio', valor: 'comprobante-sintetico' });
  expect(await revision.reintentar(op.orden, op.op_id)).toBe(false);
  await base.meta.delete('sync:envio');
  control.vigente = false;
  expect(await revision.reintentar(op.orden, op.op_id)).toBe(false);
  await expect(revision.listar()).rejects.toThrow('acceso');
  expect(await base.outbox.get(op.orden)).toEqual(op);
});

it('una época revocada no puede leer ni reintentar aunque conserve el objeto', async () => {
  const { revision, base, contexto, op } = await preparar();
  await base.limpiar(contexto);
  await expect(revision.listar()).rejects.toThrow();
  await expect(revision.reintentar(op.orden, op.op_id)).rejects.toThrow();
  expect(await base.outbox.count()).toBe(0);
});

it('la observación actualiza motivos al cambiar la cola y se puede retirar', async () => {
  const { revision, base, op } = await preparar();
  const recibir = vi.fn();
  const error = vi.fn();
  const retirar = revision.observar(0, recibir, error);
  await vi.waitFor(() => expect(recibir).toHaveBeenCalled());
  await revision.reintentar(op.orden, op.op_id);
  await vi.waitFor(() => expect(recibir.mock.lastCall?.[0].filas).toHaveLength(0));
  retirar();
  expect(error).not.toHaveBeenCalled();
  expect(await base.outbox.count()).toBe(1);
});
