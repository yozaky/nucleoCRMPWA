import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { SwUpdate, type VersionEvent, type UnrecoverableStateEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { ES_NATIVO } from './refresh-store.js';
import {
  ActualizacionPwaService,
  PERMITIR_RECARGA_PWA,
  RECARGAR_PWA,
} from './actualizacion-pwa.service.js';

afterEach(() => TestBed.resetTestingModule());
const lista: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'anterior' },
  latestVersion: { hash: 'nueva' },
};
function preparar(habilitado = true, nativo = false) {
  const eventos = new Subject<VersionEvent>();
  const fallos = new Subject<UnrecoverableStateEvent>();
  const permitir = vi.fn<() => Promise<boolean>>(async () => true);
  const recargar = vi.fn();
  const comprobar = vi.fn<() => Promise<boolean>>(async () => false);
  const documento = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    defaultView: new EventTarget(),
  });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SwUpdate,
        useValue: {
          isEnabled: habilitado,
          versionUpdates: eventos,
          unrecoverable: fallos,
          checkForUpdate: comprobar,
        },
      },
      { provide: ES_NATIVO, useValue: nativo },
      { provide: PERMITIR_RECARGA_PWA, useValue: permitir },
      { provide: RECARGAR_PWA, useValue: recargar },
      { provide: DOCUMENT, useValue: documento },
    ],
  });
  return {
    servicio: TestBed.inject(ActualizacionPwaService),
    eventos,
    fallos,
    permitir,
    recargar,
    comprobar,
    documento,
  };
}
it('comprueba al volver a primer plano o recuperar red, sin duplicar ni consultar en segundo plano', async () => {
  const { documento, comprobar } = preparar();
  documento.visibilityState = 'hidden';
  documento.dispatchEvent(new Event('visibilitychange'));
  expect(comprobar).not.toHaveBeenCalled();
  documento.visibilityState = 'visible';
  documento.dispatchEvent(new Event('visibilitychange'));
  documento.defaultView.dispatchEvent(new Event('online'));
  expect(comprobar).toHaveBeenCalledOnce();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  documento.defaultView.dispatchEvent(new Event('online'));
  expect(comprobar).toHaveBeenCalledTimes(2);
  TestBed.resetTestingModule();
  documento.dispatchEvent(new Event('visibilitychange'));
  expect(comprobar).toHaveBeenCalledTimes(2);
});
it('ofrece recargar solo cuando la versión está lista y nunca recarga automáticamente', async () => {
  const { servicio, eventos, recargar } = preparar();
  eventos.next({ type: 'VERSION_DETECTED', version: { hash: 'nueva' } });
  expect(servicio.avisos()).toEqual([]);
  eventos.next(lista);
  expect(servicio.avisos()[0]?.mensaje).toContain('Hay una versión nueva');
  expect(recargar).not.toHaveBeenCalled();
  await servicio.recargar();
  expect(recargar).toHaveBeenCalledOnce();
});
it('permite posponer y un cierre anterior no descarta otra actualización', () => {
  const { servicio, eventos } = preparar();
  eventos.next(lista);
  const anterior = servicio.avisos()[0]?.id ?? 0;
  eventos.next(lista);
  servicio.posponer(anterior);
  expect(servicio.avisos()).toHaveLength(1);
  servicio.posponer(servicio.avisos()[0]?.id ?? 0);
  expect(servicio.avisos()).toEqual([]);
});
it('respeta el contrato de pendientes y comunica el bloqueo sin recargar', async () => {
  const { servicio, eventos, permitir, recargar } = preparar();
  permitir.mockResolvedValue(false);
  eventos.next(lista);
  await servicio.recargar();
  expect(recargar).not.toHaveBeenCalled();
  expect(servicio.avisos()[0]?.mensaje).toContain('pendientes');
  expect(servicio.recargando()).toBe(false);
});
it('no recarga si se pospone mientras se comprueban pendientes', async () => {
  const { servicio, eventos, permitir, recargar } = preparar();
  let resolver: ((valor: boolean) => void) | undefined;
  permitir.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        resolver = resolve;
      }),
  );
  eventos.next(lista);
  const pendiente = servicio.recargar();
  await servicio.recargar();
  servicio.posponer(servicio.avisos()[0]?.id ?? 0);
  resolver?.(true);
  await pendiente;
  expect(permitir).toHaveBeenCalledOnce();
  expect(recargar).not.toHaveBeenCalled();
});
it('omite fallas de instalación y no expone las razones técnicas de un estado irrecuperable', () => {
  const { servicio, eventos, fallos } = preparar();
  eventos.next({
    type: 'VERSION_INSTALLATION_FAILED',
    version: { hash: 'nueva' },
    error: 'URL privada sintética',
  });
  expect(servicio.avisos()).toEqual([]);
  fallos.next({ type: 'UNRECOVERABLE_STATE', reason: 'URL privada sintética' });
  expect(servicio.avisos()[0]?.mensaje).toBe(
    'Se necesita recargar Núcleo para continuar. Guarda tus cambios antes de recargar.',
  );
});
it('no ofrece actualización en nativo ni con service worker deshabilitado', () => {
  const { servicio, eventos } = preparar(false);
  eventos.next(lista);
  expect(servicio.avisos()).toEqual([]);
  TestBed.resetTestingModule();
  const nativo = preparar(true, true);
  nativo.eventos.next(lista);
  expect(nativo.servicio.avisos()).toEqual([]);
});
