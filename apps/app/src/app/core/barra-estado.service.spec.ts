import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { BarraEstadoService, CARGAR_BARRA_ESTADO } from './barra-estado.service.js';
import { ES_NATIVO } from './refresh-store.js';

afterEach(() => TestBed.resetTestingModule());

it('aplica el estilo claro y oscuro en orden sin cargar otro motor de temas', async () => {
  const aplicar = vi.fn(async (oscuro: boolean) => {
    void oscuro;
  });
  const cargar = vi.fn(async () => aplicar);
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_BARRA_ESTADO, useValue: cargar }],
  });
  const barra = TestBed.inject(BarraEstadoService);
  await barra.actualizar(false);
  await barra.actualizar(true);
  expect(aplicar.mock.calls.map(([v]) => v)).toEqual([false, true]);
  expect(cargar).toHaveBeenCalledOnce();
});

it('un cambio durante la carga conserva únicamente el tema más reciente', async () => {
  const aplicar = vi.fn(async () => {});
  let resolver: (fn: (oscuro: boolean) => Promise<void>) => void = () => {};
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CARGAR_BARRA_ESTADO,
        useValue: () =>
          new Promise((r) => {
            resolver = r;
          }),
      },
    ],
  });
  const barra = TestBed.inject(BarraEstadoService);
  const a = barra.actualizar(false);
  await Promise.resolve();
  const b = barra.actualizar(true);
  resolver(aplicar);
  await Promise.all([a, b]);
  expect(aplicar).toHaveBeenCalledOnce();
  expect(aplicar).toHaveBeenCalledWith(true);
});

it('se recupera tras un error y no actualiza la barra después de destruir el contexto', async () => {
  const aplicar = vi.fn(async () => {}),
    cargar = vi.fn(async () => aplicar);
  cargar.mockRejectedValueOnce(new Error('Fallo sintético'));
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_BARRA_ESTADO, useValue: cargar }],
  });
  const barra = TestBed.inject(BarraEstadoService);
  await barra.actualizar(false);
  await barra.actualizar(true);
  TestBed.resetTestingModule();
  await barra.actualizar(false);
  expect(aplicar).toHaveBeenCalledOnce();
});

it('web no carga la barra nativa; la fábrica nativa resuelve una función, sin proxy thenable', async () => {
  expect(TestBed.inject(CARGAR_BARRA_ESTADO)).toBeNull();
  await TestBed.inject(BarraEstadoService).actualizar(false);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: ES_NATIVO, useValue: true }] });
  expect(typeof (await TestBed.inject(CARGAR_BARRA_ESTADO)!())).toBe('function');
});
