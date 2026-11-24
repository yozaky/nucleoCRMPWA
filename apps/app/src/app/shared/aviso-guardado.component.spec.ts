import { LiveAnnouncer } from '@angular/cdk/a11y';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { EstadoSyncService, type EstadoGuardado } from '../core/estado-sync.service.js';
import { AvisoGuardadoComponent } from './aviso-guardado.component.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});
function preparar() {
  let ahora = 10000;
  vi.spyOn(Date, 'now').mockImplementation(() => ahora);
  const estado = {
    pendientes: signal<number | null>(0),
    estadoGuardado: signal<EstadoGuardado | null>(null),
    mensaje: signal('Preparando datos guardados.'),
  };
  const announce = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    imports: [AvisoGuardadoComponent],
    providers: [
      { provide: EstadoSyncService, useValue: estado },
      { provide: LiveAnnouncer, useValue: { announce } },
    ],
  });
  const fixture = TestBed.createComponent(AvisoGuardadoComponent);
  TestBed.tick();
  return {
    estado,
    announce,
    fixture,
    avanzar: (ms: number) => {
      ahora += ms;
    },
  };
}

it('no anuncia carga inicial, Al día inicial ni Enviando', () => {
  const { estado, announce } = preparar();
  estado.estadoGuardado.set('al-dia');
  TestBed.tick();
  estado.pendientes.set(1);
  estado.estadoGuardado.set('enviando');
  TestBed.tick();
  estado.pendientes.set(0);
  estado.estadoGuardado.set('al-dia');
  TestBed.tick();
  expect(announce).not.toHaveBeenCalled();
});

it('anuncia Al día una sola vez tras pendientes sostenidos al menos tres segundos', () => {
  const { estado, announce, avanzar } = preparar();
  estado.pendientes.set(1);
  estado.estadoGuardado.set('pendiente');
  TestBed.tick();
  avanzar(3000);
  estado.estadoGuardado.set('enviando');
  TestBed.tick();
  estado.pendientes.set(0);
  estado.estadoGuardado.set('al-dia');
  TestBed.tick();
  expect(announce).toHaveBeenCalledExactlyOnceWith('Al día', 'polite');
  estado.mensaje.set('Sincronización al día.');
  TestBed.tick();
  expect(announce).toHaveBeenCalledTimes(1);
});

it('anuncia atención de inmediato sin repetirla por cambios del contador', () => {
  const { estado, announce } = preparar();
  estado.mensaje.set('No se pudo leer. Reintenta.');
  estado.estadoGuardado.set('atencion');
  TestBed.tick();
  expect(announce).toHaveBeenCalledExactlyOnceWith(
    'Requiere atención. No se pudo leer. Reintenta.',
    'assertive',
  );
  estado.pendientes.set(2);
  TestBed.tick();
  expect(announce).toHaveBeenCalledTimes(1);
});

it('una descarga larga después de un envío rápido no cuenta como pendientes sostenidos', () => {
  const { estado, announce, avanzar } = preparar();
  estado.pendientes.set(1);
  estado.estadoGuardado.set('enviando');
  TestBed.tick();
  avanzar(1000);
  estado.pendientes.set(0);
  estado.estadoGuardado.set(null);
  TestBed.tick();
  avanzar(10000);
  estado.estadoGuardado.set('al-dia');
  TestBed.tick();
  expect(announce).not.toHaveBeenCalled();
});

it('descarta la historia pendiente al cambiar de ámbito y al destruir la vista', () => {
  const { estado, announce, avanzar, fixture } = preparar();
  estado.pendientes.set(1);
  estado.estadoGuardado.set('pendiente');
  TestBed.tick();
  avanzar(5000);
  estado.pendientes.set(null);
  estado.estadoGuardado.set(null);
  TestBed.tick();
  estado.pendientes.set(0);
  estado.estadoGuardado.set('al-dia');
  TestBed.tick();
  expect(announce).not.toHaveBeenCalled();
  fixture.destroy();
  estado.estadoGuardado.set('atencion');
  TestBed.tick();
  expect(announce).not.toHaveBeenCalled();
});
