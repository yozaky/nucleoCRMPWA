import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { AccesoService } from './acceso.service.js';
import { ApiError } from './api-error.js';
import { EstadoSyncService } from './estado-sync.service.js';
import type { FaseSync, ResultadoMotorSync } from './motor-sync.js';
import type { EstadoProgramadorSync } from './programador-sync.js';
import { RedService } from './red.service.js';
import type { ResumenColaSync } from './runtime-sync.js';
import { SyncService } from './sync.service.js';

function preparar() {
  const sync = {
    cola: signal<ResumenColaSync | null>({ ordenes: [], pendientes: 0, enviando: 0, errores: 0 }),
    estado: signal<EstadoProgramadorSync>('inactivo'),
    fase: signal<FaseSync>('inactivo'),
    resultado: signal<ResultadoMotorSync | null>(null),
    error: signal<ApiError | null>(null),
    progreso: signal<{ tipo: 'bootstrap' | 'pull'; paginas: number; aplicados: number } | null>(
      null,
    ),
    sincronizarAhora: vi.fn(),
  };
  const enLinea = signal(true);
  const local = signal(false);
  const modo = signal('escritura');
  TestBed.configureTestingModule({
    providers: [
      { provide: SyncService, useValue: sync },
      { provide: RedService, useValue: { enLinea } },
      {
        provide: AccesoService,
        useValue: { local, sesion: () => ({ suscripcion: { modo: modo() } }) },
      },
    ],
  });
  return { vista: TestBed.inject(EstadoSyncService), sync, enLinea, local, modo };
}
afterEach(() => TestBed.resetTestingModule());

it('no anuncia cero pendientes ni éxito mientras se lee el almacén', () => {
  const { vista, sync } = preparar();
  sync.cola.set(null);
  expect(vista.pendientes()).toBeNull();
  expect(vista.mensaje()).toBe('Preparando datos guardados.');
  sync.error.set(new ApiError(503, 'ALMACEN_NO_DISPONIBLE', 'No se pudo leer. Reintenta.'));
  expect(vista.mensaje()).toBe('No se pudo leer. Reintenta.');
  expect(vista.franja()).toBe(vista.mensaje());
});

it('un ciclo completo con errores o pendientes no se presenta como al día', () => {
  const { vista, sync } = preparar();
  sync.resultado.set({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'pull', aplicados: 0 },
  });
  expect(vista.mensaje()).toBe('Sincronización al día.');
  expect(vista.franja()).toBeNull();
  sync.cola.set({ ordenes: [1, 2, 3], pendientes: 1, enviando: 1, errores: 1 });
  expect(vista.pendientes()).toBe(3);
  expect(vista.mensaje()).toBe('Hay cambios por revisar.');
  expect(vista.franja()).toBe(vista.mensaje());
  sync.cola.set({ ordenes: [1], pendientes: 1, enviando: 0, errores: 0 });
  expect(vista.mensaje()).toBe('Cambios pendientes de enviar.');
});

it('red y acceso local prevalecen sobre un resultado anterior y conservan conteos', () => {
  const { vista, sync, enLinea, local } = preparar();
  sync.resultado.set({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'pull', aplicados: 0 },
  });
  sync.cola.set({ ordenes: [1], pendientes: 1, enviando: 0, errores: 0 });
  enLinea.set(false);
  expect(vista.mensaje()).toContain('Sin conexión.');
  expect(vista.puedeSincronizar()).toBe(false);
  expect(vista.franja()).toBeNull();
  expect(vista.pendientes()).toBe(1);
  enLinea.set(true);
  local.set(true);
  expect(vista.mensaje()).toContain('Consulta de datos guardados.');
  expect(vista.puedeSincronizar()).toBe(true);
});

it('la descarga en curso informa la página y los elementos aplicados', () => {
  const { vista, sync } = preparar();
  sync.estado.set('sincronizando');
  sync.fase.set('descargando');
  expect(vista.mensaje()).toBe('Descargando cambios.');
  sync.progreso.set({ tipo: 'bootstrap', paginas: 4, aplicados: 18 });
  expect(vista.mensaje()).toBe('Descargando datos. Página 4, 18 elementos.');
  expect(vista.franja()).toBe(vista.mensaje());
  expect(vista.puedeSincronizar()).toBe(false);
});

it('un pull sin filas nuevas no muestra la franja y un pull con cambios sí', () => {
  const { vista, sync } = preparar();
  sync.estado.set('sincronizando');
  sync.fase.set('descargando');
  sync.progreso.set({ tipo: 'pull', paginas: 1, aplicados: 0 });
  expect(vista.mensaje()).toBe('Revisando cambios nuevos.');
  expect(vista.franja()).toBeNull();
  sync.progreso.set({ tipo: 'pull', paginas: 2, aplicados: 5 });
  expect(vista.mensaje()).toBe('Descargando cambios. Página 2, 5 elementos actualizados.');
  expect(vista.franja()).toBe(vista.mensaje());
});

it('envío, descarga y bloqueo compartido deshabilitan repeticiones mientras trabajan', () => {
  const { vista, sync } = preparar();
  sync.estado.set('sincronizando');
  sync.fase.set('enviando');
  expect(vista.mensaje()).toBe('Enviando cambios.');
  expect(vista.puedeSincronizar()).toBe(false);
  sync.fase.set('descargando');
  expect(vista.mensaje()).toBe('Descargando cambios.');
  sync.estado.set('esperando-turno');
  expect(vista.mensaje()).toContain('otra pestaña');
  expect(vista.ocupado()).toBe(true);
});

it.each([
  ['limitado', 'Volveremos a sincronizar'],
  ['fallo', 'Reintentamos automáticamente'],
] as const)('explica espera %s sin inventar una cuenta regresiva', (estado, mensaje) => {
  const { vista, sync } = preparar();
  sync.estado.set('esperando');
  sync.resultado.set({
    estado,
    error: new ApiError(503, 'ERROR_INTERNO', 'Fallo.'),
    reintentar_ms: 5000,
  });
  expect(vista.mensaje()).toContain(mensaje);
  expect(vista.puedeSincronizar()).toBe(true);
});

it.each([
  ['actualizar', 'Actualiza Núcleo'],
  ['sesion', 'Inicia sesión'],
  ['sin-permiso', 'No tienes acceso'],
  ['almacen', 'No se pudieron leer'],
  ['sin-conexion', 'El servidor no respondió'],
] as const)('explica el resultado terminal %s sin mostrar éxito previo', (estado, mensaje) => {
  const { vista, sync } = preparar();
  sync.estado.set('detenido');
  sync.resultado.set(
    estado === 'almacen' || estado === 'sin-conexion'
      ? { estado }
      : { estado, error: new ApiError(503, 'ERROR_INTERNO', 'Fallo.'), reintentar_ms: null },
  );
  expect(vista.mensaje()).toContain(mensaje);
  expect(vista.franja()).toBe(vista.mensaje());
  expect(vista.puedeSincronizar()).toBe(estado !== 'actualizar');
});

it('explica consulta sin prometer enviar, pero permite actualizar lecturas', () => {
  const { vista, modo } = preparar();
  modo.set('lectura');
  expect(vista.mensaje()).toContain('Solo consulta.');
  expect(vista.puedeSincronizar()).toBe(true);
});

it('reserva Al día para una comprobación completa con cola vacía y conexión vigente', () => {
  const { vista, sync, enLinea, local } = preparar();
  expect(vista.estadoGuardado()).toBeNull();
  sync.resultado.set({
    estado: 'completo',
    continuar: false,
    descarga: { tipo: 'pull', aplicados: 0 },
  });
  expect(vista.etiquetaGuardado()).toBe('Al día');
  enLinea.set(false);
  expect(vista.estadoGuardado()).toBeNull();
  enLinea.set(true);
  local.set(true);
  expect(vista.estadoGuardado()).toBeNull();
  sync.cola.set(null);
  expect(vista.etiquetaGuardado()).toBeNull();
});

it('distingue el envío activo de los cambios retenidos y conserva atención sobre la desconexión', () => {
  const { vista, sync, enLinea } = preparar();
  sync.cola.set({ ordenes: [1], pendientes: 0, enviando: 1, errores: 0 });
  expect(vista.etiquetaGuardado()).toBe('Pendiente de enviar');
  sync.estado.set('sincronizando');
  sync.fase.set('enviando');
  expect(vista.etiquetaGuardado()).toBe('Enviando');
  enLinea.set(false);
  expect(vista.etiquetaGuardado()).toBe('Pendiente de enviar');
  sync.error.set(new ApiError(503, 'ALMACEN_NO_DISPONIBLE', 'No se pudo leer. Reintenta.'));
  expect(vista.etiquetaGuardado()).toBe('Requiere atención');
  expect(vista.mensaje()).toBe('No se pudo leer. Reintenta.');
  expect(vista.franja()).toBe('No se pudo leer. Reintenta.');
});

it('los errores de cola y el acceso rechazado prevalecen sobre un envío o éxito anterior', () => {
  const { vista, sync } = preparar();
  sync.estado.set('sincronizando');
  sync.fase.set('enviando');
  sync.cola.set({ ordenes: [1], pendientes: 0, enviando: 0, errores: 1 });
  expect(vista.etiquetaGuardado()).toBe('Requiere atención');
  sync.cola.set({ ordenes: [], pendientes: 0, enviando: 0, errores: 0 });
  sync.resultado.set({
    estado: 'sin-permiso',
    error: new ApiError(403, 'SIN_PERMISO', 'Sin acceso.'),
    reintentar_ms: null,
  });
  expect(vista.etiquetaGuardado()).toBe('Requiere atención');
});
