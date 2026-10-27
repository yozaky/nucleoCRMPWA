import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import type { ConnectionStatus } from '@capacitor/network';
import { CARGAR_RED_NATIVA, RedService } from './red.service.js';
import { PreferenciasService } from './preferencias.service.js';
import { ES_NATIVO } from './refresh-store.js';
import { CARGAR_PREFERENCIAS_NATIVAS } from './preferencias-nativas.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  localStorage.clear();
});
function preparar() {
  let avisar: (estado: ConnectionStatus) => void = () => {};
  let resolver: (estado: ConnectionStatus) => void = () => {};
  const quitar = vi.fn(async () => {});
  const plugin = {
    addListener: vi.fn(async (_: string, callback: typeof avisar) => {
      avisar = callback;
      return { remove: quitar };
    }),
    getStatus: vi.fn(
      () =>
        new Promise<ConnectionStatus>((r) => {
          resolver = r;
        }),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: ES_NATIVO, useValue: true },
      { provide: CARGAR_PREFERENCIAS_NATIVAS, useValue: null },
      { provide: CARGAR_RED_NATIVA, useValue: async () => plugin },
    ],
  });
  const red = TestBed.inject(RedService);
  return {
    red,
    plugin,
    quitar,
    avisar: (e: ConnectionStatus) => avisar(e),
    resolver: (e: ConnectionStatus) => resolver(e),
  };
}

it('un evento nativo reciente prevalece sobre una lectura inicial tardía y los eventos web', async () => {
  const p = preparar();
  await vi.waitFor(() => expect(p.plugin.getStatus).toHaveBeenCalledOnce());
  p.avisar({ connected: false, connectionType: 'none' });
  p.resolver({ connected: true, connectionType: 'wifi' });
  await Promise.resolve();
  window.dispatchEvent(new Event('online'));
  expect(p.red.enLinea()).toBe(false);
  expect(p.red.tipoConexion()).toBe('none');
  const conectar = vi.fn();
  window.addEventListener('online', conectar, { once: true });
  p.avisar({ connected: true, connectionType: 'cellular' });
  expect(p.red.enLinea()).toBe(true);
  expect(conectar).toHaveBeenCalledOnce();
});

it('ahorro de datos reconoce wifi nativa y retira el listener al cerrar su contexto', async () => {
  const p = preparar();
  const preferencias = TestBed.inject(PreferenciasService);
  preferencias.iniciar();
  preferencias.cambiarAhorro(true);
  await vi.waitFor(() => expect(p.plugin.getStatus).toHaveBeenCalledOnce());
  p.resolver({ connected: true, connectionType: 'cellular' });
  await vi.waitFor(() => expect(preferencias.permiteDescargaAutomatica()).toBe(false));
  p.avisar({ connected: true, connectionType: 'wifi' });
  expect(preferencias.permiteDescargaAutomatica()).toBe(true);
  TestBed.resetTestingModule();
  expect(p.quitar).toHaveBeenCalledOnce();
  p.avisar({ connected: false, connectionType: 'none' });
  expect(p.red.enLinea()).toBe(true);
});

it('un puente que falla conserva los eventos web y no produce un rechazo sin manejar', async () => {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CARGAR_RED_NATIVA,
        useValue: async () => {
          throw new Error('Fallo sintético');
        },
      },
    ],
  });
  const red = TestBed.inject(RedService);
  await Promise.resolve();
  window.dispatchEvent(new Event('offline'));
  expect(red.enLinea()).toBe(false);
  window.dispatchEvent(new Event('online'));
  expect(red.enLinea()).toBe(true);
});
