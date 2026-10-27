import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { ActividadNativaService, CARGAR_APP_NATIVA } from './actividad-nativa.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});
function preparar() {
  let avisar: (estado: { isActive: boolean }) => void = () => {};
  let resolver: (estado: { isActive: boolean }) => void = () => {};
  const quitar = vi.fn(async () => {});
  const plugin = {
    addListener: vi.fn(async (_: string, cb: typeof avisar) => {
      avisar = cb;
      return { remove: quitar };
    }),
    getState: vi.fn(
      () =>
        new Promise<{ isActive: boolean }>((r) => {
          resolver = r;
        }),
    ),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_APP_NATIVA, useValue: async () => plugin }],
  });
  const actividad = TestBed.inject(ActividadNativaService);
  return {
    actividad,
    plugin,
    quitar,
    avisar: (isActive: boolean) => avisar({ isActive }),
    resolver: (isActive: boolean) => resolver({ isActive }),
  };
}

it('pausa y reanuda una sola vez por transición sin sustituir el botón Atrás de Ionic', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.plugin.getState).toHaveBeenCalledOnce());
  p.resolver(true);
  await Promise.resolve();
  const evento = vi.spyOn(document, 'dispatchEvent');
  p.avisar(false);
  expect(p.actividad.activa()).toBe(false);
  p.avisar(false);
  p.avisar(true);
  expect(p.actividad.activa()).toBe(true);
  expect(evento).toHaveBeenCalledTimes(2);
  expect(p.plugin.addListener.mock.calls[0]?.[0]).toBe('appStateChange');
  TestBed.resetTestingModule();
  expect(p.quitar).toHaveBeenCalledOnce();
  p.avisar(false);
  expect(p.actividad.activa()).toBe(true);
});

it('ignora una lectura anterior a la transición de segundo plano', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.plugin.getState).toHaveBeenCalledOnce());
  p.avisar(false);
  p.resolver(true);
  await Promise.resolve();
  expect(p.actividad.activa()).toBe(false);
});

it('una carga que llega después de destruir no registra listeners', async () => {
  let resolver: (valor: object) => void = () => {};
  const plugin = { addListener: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CARGAR_APP_NATIVA,
        useValue: () =>
          new Promise((r) => {
            resolver = r;
          }),
      },
    ],
  });
  TestBed.inject(ActividadNativaService);
  TestBed.resetTestingModule();
  resolver(plugin);
  await Promise.resolve();
  expect(plugin.addListener).not.toHaveBeenCalled();
});

it('un error del puente conserva la visibilidad web', async () => {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CARGAR_APP_NATIVA,
        useValue: async () => {
          throw new Error('Fallo sintético');
        },
      },
    ],
  });
  const p = TestBed.inject(ActividadNativaService);
  await Promise.resolve();
  expect(p.activa()).toBe(true);
});
