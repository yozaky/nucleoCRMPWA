import { DOCUMENT } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import type { OperacionPush } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from '../data/base-local.js';
import { DatosSesion } from '../data/datos-sesion.js';
import { RepositorioClientes } from '../data/repositorio-clientes.js';
import { AccesoService } from './acceso.service.js';
import { AvisosService } from './avisos.service.js';
import { ApiError } from './api-error.js';
import { DatosDispositivoService } from './datos-dispositivo.service.js';
import { RedService } from './red.service.js';
import * as runtime from './runtime-sync.js';
import { SessionService } from './session.service.js';
import { BLOQUEO_SYNC } from './superficie-sync.js';
import { CARGAR_RUNTIME_SYNC, SyncService } from './sync.service.js';
import { TransporteHttpSync } from './transporte-sync.js';

const originales = { ...Dexie.dependencies };
const bases: BaseLocal[] = [];
afterEach(async () => {
  TestBed.resetTestingModule();
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, originales);
  vi.restoreAllMocks();
});
function pendiente<T>() {
  let resolver: ((valor: T) => void) | undefined;
  const promesa = new Promise<T>((resolve) => {
    resolver = resolve;
  });
  return { promesa, resolver: (valor: T) => resolver?.(valor) };
}
async function esperar(comprobar: () => void) {
  await vi.waitFor(
    () => {
      TestBed.tick();
      comprobar();
    },
    { timeout: 4000 },
  );
}
async function preparar(opciones: { cuenta?: boolean; visible?: boolean; enLinea?: boolean } = {}) {
  const idb = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, idb);
  const base = new BaseLocal('enlace-sync', idb);
  bases.push(base);
  const datos = new DatosSesion(base);
  const acceso = crearAccesoDiseno();
  const fixture = acceso.sesion();
  if (!fixture) throw new Error('Faltan los datos sintéticos.');
  const ambito = await datos.preparar(fixture.perfil, fixture.suscripcion);
  if (opciones.cuenta === false) acceso.limpiar();
  const estado = signal<'activa' | 'restaurando' | 'local' | 'sin-sesion'>('activa');
  const enLinea = signal(opciones.enLinea ?? true);
  const control = { token: 'credencial-sintetica', generacion: 1 };
  const sesion = {
    estado,
    contextoActual: () => control.generacion,
    tokenActual: () => control.token || null,
    renovar: vi.fn(async () => {
      acceso.confirmar(fixture.perfil, fixture.suscripcion);
      estado.set('activa');
      await datos.preparar(fixture.perfil, fixture.suscripcion);
      control.token = 'credencial-nueva-sintetica';
      return control.token;
    }),
  };
  const persistir = vi.fn(async () => false);
  const ventana = Object.assign(new EventTarget(), {
    navigator: { storage: { persist: persistir } },
  });
  const documento = Object.assign(new EventTarget(), {
    visibilityState: opciones.visible === false ? 'hidden' : 'visible',
    defaultView: ventana,
  });
  const pagina = () => ({ cambios: [], cursor: 'checkpoint-sintetico', siguiente_cursor: null });
  const bootstrap = () => ({
    ...pagina(),
    suscripcion: fixture.suscripcion,
    entidades: ['cliente'],
  });
  const transporte = {
    bootstrap: vi.fn(async (_cursor: string | null): Promise<unknown> => {
      void _cursor;
      return bootstrap();
    }),
    pull: vi.fn(async (_cursor: string): Promise<unknown> => {
      void _cursor;
      return pagina();
    }),
    push: vi.fn(async (operaciones: OperacionPush[]): Promise<unknown> => ({
      resultados: await Promise.all(
        operaciones.map(async (op) => {
          const fila = await base
            .entidad('cliente')
            .get([ambito.contexto.empresa_id, op.entidad_id]);
          if (!fila) throw new Error('Falta el cliente sintético.');
          return {
            op_id: op.op_id,
            entidad: op.entidad,
            entidad_id: op.entidad_id,
            estado: 'ok',
            version: (op.base_version ?? 0) + 1,
            datos: { ...fila.datos, version: (op.base_version ?? 0) + 1 },
          };
        }),
      ),
    })),
  };
  const cargar = vi.fn(async () => runtime);
  const abrir = vi.fn(async () => datos);
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: documento },
      { provide: AccesoService, useValue: acceso },
      { provide: SessionService, useValue: sesion },
      { provide: RedService, useValue: { enLinea } },
      { provide: DatosDispositivoService, useValue: { abrir } },
      { provide: CARGAR_RUNTIME_SYNC, useValue: cargar },
      { provide: TransporteHttpSync, useValue: transporte },
      {
        provide: BLOQUEO_SYNC,
        useValue: async (signal: AbortSignal, accion: () => Promise<void>) => {
          if (!signal.aborted) await accion();
        },
      },
    ],
  });
  return {
    base,
    datos,
    acceso,
    fixture,
    ambito,
    sesion,
    estado,
    enLinea,
    control,
    documento,
    ventana,
    persistir,
    pagina,
    bootstrap,
    transporte,
    cargar,
    abrir,
    repo: new RepositorioClientes(base, ambito.contexto),
  };
}
function iniciar() {
  const sync = TestBed.inject(SyncService);
  sync.iniciar();
  TestBed.tick();
  return sync;
}

it('sin cuenta no carga datos/motor ni solicita persistencia', async () => {
  const { cargar, abrir, persistir, transporte } = await preparar({ cuenta: false });
  iniciar();
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(cargar).not.toHaveBeenCalled();
  expect(abrir).not.toHaveBeenCalled();
  expect(persistir).not.toHaveBeenCalled();
  expect(transporte.bootstrap).not.toHaveBeenCalled();
});

it('abre bootstrap/pull una vez, solicita persistencia sin bloquear y conserva el checkpoint', async () => {
  const { base, transporte, persistir } = await preparar();
  const storage = pendiente<boolean>();
  persistir.mockReturnValueOnce(storage.promesa);
  const sync = iniciar();
  sync.iniciar();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect(transporte.bootstrap).toHaveBeenCalledOnce();
  expect(transporte.pull).toHaveBeenCalledOnce();
  expect((await base.meta.get('sync:cursor'))?.valor).toBe('checkpoint-sintetico');
  expect(sync.persistencia()).toBeNull();
  storage.resolver(false);
  await esperar(() => expect(sync.persistencia()).toBe(false));
  sync.sincronizarAhora();
  await esperar(() => expect(transporte.pull).toHaveBeenCalledTimes(2));
  expect(persistir).toHaveBeenCalledOnce();
  // Sin filas aplicadas no hay aviso: un pull en reposo no interrumpe.
  expect(TestBed.inject(AvisosService).lista()).toEqual([]);
});

it('avisa "Datos descargados." cuando el bootstrap aplica filas', async () => {
  const { base, repo, bootstrap, transporte } = await preparar();
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const registro = await repo.obtener(cliente.id);
  if (!registro) throw new Error('Falta el cliente.');
  await base.outbox.clear();
  transporte.bootstrap.mockResolvedValueOnce({
    ...bootstrap(),
    cambios: [
      {
        entidad: 'cliente',
        accion: 'upsert',
        id: registro.id,
        version: 1,
        datos: { ...registro.datos, version: 1 },
      },
    ],
  });
  const sync = iniciar();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  const resBootstrap = sync.resultado();
  expect(resBootstrap?.estado).toBe('completo');
  if (resBootstrap?.estado === 'completo') {
    expect(resBootstrap.descarga).toEqual({ tipo: 'bootstrap', aplicados: 1 });
  }
  expect(TestBed.inject(AvisosService).lista()).toEqual([
    { id: expect.any(Number), mensaje: 'Datos descargados.' },
  ]);
});

it('avisa "Datos actualizados." cuando un pull aplica cambios', async () => {
  const { repo, transporte } = await preparar();
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const registro = await repo.obtener(cliente.id);
  if (!registro) throw new Error('Falta el cliente.');
  const sync = iniciar();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  const avisos = TestBed.inject(AvisosService);
  expect(avisos.lista()).toEqual([]);
  // El push confirmó versión 2; el pull trae la 3 y sí aplica.
  transporte.pull.mockResolvedValueOnce({
    cambios: [
      {
        entidad: 'cliente',
        accion: 'upsert',
        id: registro.id,
        version: 3,
        datos: { ...registro.datos, version: 3 },
      },
    ],
    cursor: 'checkpoint-sintetico',
    siguiente_cursor: null,
  });
  sync.sincronizarAhora();
  await esperar(() => expect(transporte.pull).toHaveBeenCalledTimes(2));
  const resPull = sync.resultado();
  expect(resPull?.estado).toBe('completo');
  if (resPull?.estado === 'completo') {
    expect(resPull.descarga).toEqual({ tipo: 'pull', aplicados: 1 });
  }
  expect(avisos.lista().at(-1)?.mensaje).toBe('Datos actualizados.');
});

it('envía el pendiente inicial y confirmar o marcar estados no genera un bucle de descargas', async () => {
  const { base, repo, transporte } = await preparar();
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const sync = iniciar();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect(await base.outbox.count()).toBe(0);
  expect((await repo.obtener(cliente.id))?.estado_sync).toBe('sincronizado');
  await new Promise((resolve) => setTimeout(resolve, 2100));
  expect(transporte.push).toHaveBeenCalledOnce();
  expect(transporte.pull).toHaveBeenCalledOnce();
});

it('observa una operación nueva tras un ciclo completo y la envía automáticamente', async () => {
  const { repo, transporte } = await preparar();
  const sync = iniciar();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  await esperar(() => expect(sync.cola()?.pendientes).toBe(1));
  expect(transporte.push).not.toHaveBeenCalled();
  await esperar(() => expect(transporte.push).toHaveBeenCalledOnce());
  await esperar(() => expect(sync.cola()?.pendientes).toBe(0));
});

it('reconectar en una pestaña oculta envía los pendientes que quedaron sin red', async () => {
  const { repo, transporte, ventana, enLinea } = await preparar({
    visible: false,
    enLinea: false,
  });
  const sync = iniciar();
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  await esperar(() => expect(sync.cola()?.pendientes).toBe(1));
  expect(transporte.bootstrap).not.toHaveBeenCalled();
  enLinea.set(true);
  ventana.dispatchEvent(new Event('online'));
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect(transporte.push).toHaveBeenCalledOnce();
});

it('confirma las páginas en una pestaña oculta y volver al frente no duplica el ciclo', async () => {
  const { base, bootstrap, transporte, documento } = await preparar();
  const primera = pendiente<unknown>();
  const segunda = pendiente<unknown>();
  transporte.bootstrap.mockReturnValueOnce(primera.promesa).mockReturnValueOnce(segunda.promesa);
  const sync = iniciar();
  await esperar(() => expect(transporte.bootstrap).toHaveBeenCalledOnce());
  documento.visibilityState = 'hidden';
  documento.dispatchEvent(new Event('visibilitychange'));
  primera.resolver({ ...bootstrap(), cursor: null, siguiente_cursor: 'pagina-dos' });
  await esperar(() =>
    expect(transporte.bootstrap).toHaveBeenNthCalledWith(2, 'pagina-dos', expect.any(Function)),
  );
  expect(sync.progreso()?.paginas).toBe(1);
  documento.visibilityState = 'visible';
  documento.dispatchEvent(new Event('visibilitychange'));
  segunda.resolver(bootstrap());
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect((await base.meta.get('sync:cursor'))?.valor).toBe('checkpoint-sintetico');
  expect(transporte.bootstrap).toHaveBeenCalledTimes(2);
});

it('cerrar sesión durante una descarga impide reescribir la base ya limpia', async () => {
  const { base, datos, bootstrap, transporte, acceso, estado, control } = await preparar();
  const red = pendiente<unknown>();
  transporte.bootstrap.mockReturnValueOnce(red.promesa);
  const sync = iniciar();
  await esperar(() => expect(transporte.bootstrap).toHaveBeenCalledOnce());
  acceso.limpiar();
  estado.set('sin-sesion');
  control.generacion++;
  control.token = '';
  TestBed.tick();
  await datos.limpiar();
  red.resolver(bootstrap());
  await new Promise((resolve) => setTimeout(resolve, 30));
  for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
  expect(sync.cola()).toBeNull();
  expect(transporte.pull).not.toHaveBeenCalled();
});

it('un cambio de derechos invalida el motor viejo, preserva cola y omite push en solo lectura', async () => {
  const { datos, base, repo, fixture, acceso, bootstrap, transporte } = await preparar();
  const red = pendiente<unknown>();
  transporte.bootstrap.mockReturnValueOnce(red.promesa);
  const sync = iniciar();
  await esperar(() => expect(transporte.bootstrap).toHaveBeenCalledOnce());
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  fixture.suscripcion.modo = 'lectura';
  await datos.preparar(fixture.perfil, fixture.suscripcion);
  acceso.confirmar(fixture.perfil, fixture.suscripcion);
  TestBed.tick();
  red.resolver(bootstrap());
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  await expect(
    repo.crear({ tipo: 'persona', nombre: 'Otro cliente sintético', ciclo: 'cliente' }),
  ).rejects.toThrow('comprobar el acceso');
  await esperar(() => expect(sync.cola()?.pendientes).toBe(1));
  await new Promise((resolve) => setTimeout(resolve, 2300));
  expect(transporte.bootstrap).toHaveBeenCalledTimes(2);
  expect(transporte.push).not.toHaveBeenCalled();
  expect(await base.outbox.count()).toBe(1);
});

it('renovar con los mismos derechos o cambiar solo consumo conserva el motor y no dispara otro ciclo', async () => {
  const { fixture, datos, acceso, estado, transporte, bootstrap } = await preparar();
  const red = pendiente<unknown>();
  transporte.bootstrap.mockReturnValueOnce(red.promesa);
  const sync = iniciar();
  await esperar(() => expect(transporte.bootstrap).toHaveBeenCalledOnce());
  estado.set('restaurando');
  TestBed.tick();
  fixture.suscripcion.limites.clientes.usado = '12';
  await datos.preparar(fixture.perfil, fixture.suscripcion);
  acceso.confirmar(fixture.perfil, fixture.suscripcion);
  estado.set('activa');
  TestBed.tick();
  red.resolver(bootstrap());
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect(transporte.bootstrap).toHaveBeenCalledOnce();
  expect(transporte.pull).toHaveBeenCalledOnce();
});

it('la cuenta local no intenta renovar en bucle aunque onLine sea true; un evento explícito la recupera', async () => {
  const { datos, acceso, sesion, estado, control, ventana, transporte } = await preparar();
  const lectura = await datos.restaurarLectura();
  if (!lectura) throw new Error('Falta lectura.');
  acceso.confirmarLocal(lectura);
  estado.set('local');
  control.token = '';
  const sync = iniciar();
  await esperar(() => expect(sync.cola()).not.toBeNull());
  expect(sesion.renovar).not.toHaveBeenCalled();
  expect(transporte.bootstrap).not.toHaveBeenCalled();
  ventana.dispatchEvent(new Event('online'));
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect(sesion.renovar).toHaveBeenCalledOnce();
});

it('un cambio capturado con sesión caída recupera la sesión y envía sin botón manual', async () => {
  const { base, datos, acceso, sesion, estado, control, repo, transporte } = await preparar();
  const lectura = await datos.restaurarLectura();
  if (!lectura) throw new Error('Falta lectura.');
  acceso.confirmarLocal(lectura);
  estado.set('local');
  control.token = '';
  const sync = iniciar();
  await esperar(() => expect(sync.cola()).not.toBeNull());
  expect(sesion.renovar).not.toHaveBeenCalled();
  await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  await esperar(() => expect(sesion.renovar).toHaveBeenCalledOnce());
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  expect(transporte.push).toHaveBeenCalledOnce();
  expect(await base.outbox.count()).toBe(0);
});

it('una falla al recuperar sesión conserva el error seguro y no agenda renovaciones automáticas', async () => {
  const { datos, acceso, sesion, estado, control } = await preparar();
  const lectura = await datos.restaurarLectura();
  if (!lectura) throw new Error('Falta lectura.');
  acceso.confirmarLocal(lectura);
  estado.set('local');
  control.token = '';
  sesion.renovar.mockRejectedValueOnce(new ApiError(504, 'SIN_CONEXION', 'No se pudo conectar.'));
  const sync = iniciar();
  sync.sincronizarAhora();
  await esperar(() => expect(sesion.renovar).toHaveBeenCalledOnce());
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(sesion.renovar).toHaveBeenCalledOnce();
  expect(sync.error()?.code).toBe('SIN_CONEXION');
});

it('si falla una carga diferida, conserva un mensaje seguro y permite reintentar manualmente', async () => {
  const { cargar } = await preparar();
  cargar.mockRejectedValueOnce(new Error('Dato privado sintético'));
  const sync = iniciar();
  await esperar(() => expect(sync.error()?.code).toBe('ALMACEN_NO_DISPONIBLE'));
  expect(sync.error()?.message).not.toContain('privado');
  sync.sincronizarAhora();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
});

it('una observación fallida detiene red y se reconstruye al volver a intentar', async () => {
  const { base } = await preparar();
  const sync = iniciar();
  await esperar(() => expect(sync.resultado()?.estado).toBe('completo'));
  const contexto = await base.meta.get('contexto');
  await base.meta.put({ clave: 'contexto', valor: 'contexto-corrupto-sintetico' });
  await esperar(() => expect(sync.error()?.code).toBe('ALMACEN_NO_DISPONIBLE'));
  if (!contexto) throw new Error('Falta contexto.');
  await base.meta.put(contexto);
  sync.sincronizarAhora();
  await esperar(() => expect(sync.cola()).not.toBeNull());
  await esperar(() => expect(sync.error()).toBeNull());
});

it('destruir durante la carga impide crear motor, observadores y solicitudes de persistencia tardías', async () => {
  const { cargar, persistir, transporte } = await preparar();
  const carga = pendiente<typeof runtime>();
  cargar.mockReturnValueOnce(carga.promesa);
  iniciar();
  TestBed.resetTestingModule();
  carga.resolver(runtime);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(transporte.bootstrap).not.toHaveBeenCalled();
  expect(persistir).not.toHaveBeenCalled();
});
