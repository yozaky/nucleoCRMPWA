import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { ES_NATIVO } from './refresh-store.js';
import { BLOQUEO_SYNC, crearBloqueoNativoSync } from './superficie-sync.js';

afterEach(() => TestBed.resetTestingModule());
it('el navegador sin Web Locks falla cerrado y nunca usa la exclusión nativa', async () => {
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: { defaultView: { navigator: {} } } },
      { provide: ES_NATIVO, useValue: false },
    ],
  });
  const accion = vi.fn(async () => {});
  await expect(TestBed.inject(BLOQUEO_SYNC)(new AbortController().signal, accion)).rejects.toThrow(
    'coordinar',
  );
  expect(accion).not.toHaveBeenCalled();
});

it('dos adaptadores nativos comparten exclusión y cancelar un turno pendiente no libera al escritor actual', async () => {
  let liberar: (() => void) | undefined;
  const red = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  const primero = vi.fn(async () => red);
  const segundo = vi.fn(async () => {});
  const tercero = vi.fn(async () => {});
  const cancelar = new AbortController();
  const a = crearBloqueoNativoSync()(new AbortController().signal, primero);
  const b = crearBloqueoNativoSync()(cancelar.signal, segundo);
  const c = crearBloqueoNativoSync()(new AbortController().signal, tercero);
  cancelar.abort();
  await expect(b).rejects.toMatchObject({ name: 'AbortError' });
  expect(primero).toHaveBeenCalledOnce();
  expect(tercero).not.toHaveBeenCalled();
  liberar?.();
  await Promise.all([a, c]);
  expect(segundo).not.toHaveBeenCalled();
  expect(tercero).toHaveBeenCalledOnce();
});

it('la app nativa sin Web Locks obtiene el adaptador local sin bloquear la ejecución', async () => {
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: { defaultView: { navigator: {} } } },
      { provide: ES_NATIVO, useValue: true },
    ],
  });
  const accion = vi.fn(async () => {});
  await TestBed.inject(BLOQUEO_SYNC)(new AbortController().signal, accion);
  expect(accion).toHaveBeenCalledOnce();
});
