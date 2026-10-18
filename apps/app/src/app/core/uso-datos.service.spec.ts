import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { CLAVE_USO_DATOS, RELOJ_DATOS, UsoDatosService } from './uso-datos.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});

function preparar(inicial: string | null = null) {
  let fecha = new Date(2026, 9, 17);
  let registro = inicial;
  const storage = {
    getItem: vi.fn(() => registro),
    setItem: vi.fn((_clave: string, valor: string) => {
      registro = valor;
    }),
  };
  const lock = vi.fn(async (_clave: string, ejecutar: () => void) => ejecutar());
  const ventana = Object.assign(new EventTarget(), {
    localStorage: storage,
    navigator: { locks: { request: lock } },
    location: { origin: 'http://localhost' },
    performance: { timeOrigin: fecha.getTime(), getEntriesByType: () => [] },
  });
  const documento = Object.assign(new EventTarget(), {
    defaultView: ventana,
    readyState: 'complete',
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: documento },
      { provide: RELOJ_DATOS, useValue: () => fecha },
    ],
  });
  const servicio = TestBed.inject(UsoDatosService);
  return {
    servicio,
    ventana,
    documento,
    storage,
    lock,
    cambiarFecha: (valor: Date) => {
      fecha = valor;
    },
  };
}

it.each([
  null,
  'no-json',
  '{"mes":"2026-09","bytes":900}',
  '{"mes":"2026-10","bytes":-1}',
  '{"mes":"2026-10","bytes":"100"}',
])('ignora datos inválidos o de otro mes: %s', (guardado) => {
  const { servicio } = preparar(guardado);
  servicio.iniciar();
  expect(servicio.uso()).toEqual({ mes: '2026-10', bytes: 0 });
});

it('restaura, suma concurrentemente con Web Locks y solo persiste mes y bytes', async () => {
  const { servicio, storage, lock } = preparar('{"mes":"2026-10","bytes":100}');
  servicio.iniciar();
  servicio.iniciar();
  await Promise.all([servicio.registrarDescarga(300), servicio.registrarDescarga(200)]);
  expect(servicio.uso()).toEqual({ mes: '2026-10', bytes: 600 });
  expect(JSON.parse(storage.setItem.mock.lastCall?.[1] ?? 'null')).toEqual({
    mes: '2026-10',
    bytes: 600,
  });
  expect(lock).toHaveBeenCalledTimes(2);
  expect(storage.setItem.mock.lastCall?.[0]).toBe(CLAVE_USO_DATOS);
});

it('rechaza bytes no medibles y reinicia al cambiar de mes sin un temporizador', async () => {
  const { servicio, documento, cambiarFecha } = preparar();
  servicio.iniciar();
  for (const bytes of [-1, 0, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])
    await servicio.registrarDescarga(bytes);
  expect(servicio.uso().bytes).toBe(0);
  await servicio.registrarDescarga(40);
  cambiarFecha(new Date(2026, 10, 1));
  documento.dispatchEvent(new Event('visibilitychange'));
  expect(servicio.uso()).toEqual({ mes: '2026-11', bytes: 0 });
  await servicio.registrarDescarga(30, new Date(2026, 9, 31));
  expect(servicio.uso().bytes).toBe(0);
  await servicio.registrarDescarga(20);
  expect(servicio.uso().bytes).toBe(20);
});

it('suma envíos y descargas en la misma cola y conserva el formato del contador existente', async () => {
  const { servicio, storage, cambiarFecha } = preparar('{"mes":"2026-10","bytes":100}');
  servicio.iniciar();
  await Promise.all([servicio.registrarEnvio(25), servicio.registrarDescarga(70)]);
  expect(servicio.uso()).toEqual({ mes: '2026-10', bytes: 195 });
  expect(JSON.parse(storage.setItem.mock.lastCall?.[1] ?? 'null')).toEqual(servicio.uso());
  for (const bytes of [-1, 0, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])
    await servicio.registrarEnvio(bytes);
  expect(servicio.uso().bytes).toBe(195);
  cambiarFecha(new Date(2026, 10, 1));
  await servicio.registrarEnvio(80, new Date(2026, 9, 31));
  await servicio.registrarEnvio(40);
  expect(servicio.uso()).toEqual({ mes: '2026-11', bytes: 40 });
});

it('mantiene lo medido en memoria ante fallas de escritura y lectura', async () => {
  const { servicio, storage } = preparar();
  servicio.iniciar();
  storage.setItem.mockImplementation(() => {
    throw new Error('Sin espacio');
  });
  await servicio.registrarDescarga(30);
  await servicio.registrarDescarga(20);
  expect(servicio.uso().bytes).toBe(50);
  expect(servicio.aviso()).toContain('guardar');
  storage.getItem.mockImplementation(() => {
    throw new Error('Bloqueado');
  });
  await servicio.registrarDescarga(10);
  expect(servicio.uso().bytes).toBe(60);
});

it('acepta cambios o limpieza en otra pestaña y retira sus listeners', () => {
  const { servicio, ventana } = preparar();
  servicio.iniciar();
  ventana.dispatchEvent(
    new StorageEvent('storage', {
      key: CLAVE_USO_DATOS,
      newValue: '{"mes":"2026-10","bytes":500}',
    }),
  );
  expect(servicio.uso().bytes).toBe(500);
  ventana.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect(servicio.uso().bytes).toBe(0);
  TestBed.resetTestingModule();
  ventana.dispatchEvent(
    new StorageEvent('storage', {
      key: CLAVE_USO_DATOS,
      newValue: '{"mes":"2026-10","bytes":200}',
    }),
  );
  expect(servicio.uso().bytes).toBe(0);
});

it('observa recursos propios sin contar caché o ajenos y desconecta el observador', async () => {
  let recibir: (entradas: PerformanceEntry[]) => void = () => {};
  const desconectar = vi.fn();
  const observar = vi.fn();
  class Observador {
    constructor(callback: PerformanceObserverCallback) {
      recibir = (entradas) =>
        callback(
          { getEntries: () => entradas } as PerformanceObserverEntryList,
          this as unknown as PerformanceObserver,
        );
    }
    observe = observar;
    disconnect = desconectar;
  }
  vi.stubGlobal('PerformanceObserver', Observador);
  const { servicio } = preparar();
  servicio.iniciar();
  const entrada = (name: string, transferSize: number) => ({
    name,
    transferSize,
    startTime: 0,
    entryType: 'resource',
    duration: 0,
    toJSON: () => ({}),
  });
  recibir([
    entrada('http://localhost/api/v1/sync/push', 300),
    entrada('http://localhost/cache', 0),
    entrada('https://ajeno.invalid/datos', 700),
  ]);
  await servicio.registrarEnvio(18);
  await vi.waitFor(() => expect(servicio.uso().bytes).toBe(318));
  expect(observar).toHaveBeenCalledWith({ type: 'resource', buffered: true });
  TestBed.resetTestingModule();
  expect(desconectar).toHaveBeenCalledOnce();
});
