import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import {
  PreferenciasNativasService,
  CARGAR_PREFERENCIAS_NATIVAS,
} from './preferencias-nativas.service.js';

afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
  vi.useRealTimers();
});
function preparar(
  get = async ({ key }: { key: string }) => ({
    value:
      key === 'nu-tema' ? 'oscuro' : '{"texto":"grande","ahorro_datos":true,"privado":"retirar"}',
  }),
) {
  const plugin = {
    get: vi.fn(get),
    set: vi.fn(async (opciones: { key: string; value: string }) => {
      void opciones;
    }),
  };
  const cargar = vi.fn(async () => plugin);
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_PREFERENCIAS_NATIVAS, useValue: cargar }],
  });
  return { plugin, cargar, servicio: TestBed.inject(PreferenciasNativasService) };
}

it('restaura solo preferencias permitidas y retira campos extra del espejo local', async () => {
  const p = preparar();
  await p.servicio.restaurar();
  expect(localStorage.getItem('nu-tema')).toBe('oscuro');
  expect(localStorage.getItem('nu-preferencias')).toBe('{"texto":"grande","ahorro_datos":true}');
  expect(p.plugin.get.mock.calls.map(([v]) => v.key)).toEqual(['nu-tema', 'nu-preferencias']);
});

it.each([
  '{"texto":["normal"],"ahorro_datos":true}',
  '{"texto":"grande","ahorro_datos":"true"}',
  'sin-json',
])('descarta preferencias nativas inválidas sin borrar el espejo válido: %s', async (value) => {
  const p = preparar(async () => ({ value }));
  localStorage.setItem('nu-preferencias', '{"texto":"normal","ahorro_datos":false}');
  await p.servicio.restaurar();
  expect(localStorage.getItem('nu-preferencias')).toBe('{"texto":"normal","ahorro_datos":false}');
});

it('web no carga el plugin ni cambia el almacenamiento al restaurar', async () => {
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_PREFERENCIAS_NATIVAS, useValue: null }],
  });
  localStorage.setItem('nu-tema', 'claro');
  const servicio = TestBed.inject(PreferenciasNativasService);
  await servicio.restaurar();
  await servicio.guardar('nu-tema', 'oscuro');
  expect(localStorage.getItem('nu-tema')).toBe('claro');
});

it('las escrituras conservan el orden y una lectura tardía no reemplaza un cambio nuevo', async () => {
  const liberar: Array<(v: { value: string }) => void> = [];
  const p = preparar(
    async () =>
      new Promise((r) => {
        liberar.push(r);
      }),
  );
  const lectura = p.servicio.restaurar();
  await vi.waitFor(() => expect(p.plugin.get).toHaveBeenCalledTimes(2));
  localStorage.setItem('nu-tema', 'claro');
  await p.servicio.guardar('nu-tema', 'claro');
  liberar[0]?.({ value: 'oscuro' });
  liberar[1]?.({ value: '{"texto":"grande","ahorro_datos":true}' });
  await lectura;
  expect(localStorage.getItem('nu-tema')).toBe('claro');
  expect(localStorage.getItem('nu-preferencias')).toContain('grande');
});

it('una restauración posterior a la destrucción no cambia el espejo local', async () => {
  const liberar: Array<(v: { value: string }) => void> = [];
  const p = preparar(
    async () =>
      new Promise((r) => {
        liberar.push(r);
      }),
  );
  const lectura = p.servicio.restaurar();
  await vi.waitFor(() => expect(p.plugin.get).toHaveBeenCalledTimes(2));
  TestBed.resetTestingModule();
  for (const resolver of liberar) resolver({ value: 'oscuro' });
  await lectura;
  expect(localStorage.getItem('nu-tema')).toBeNull();
});

it('serializa cambios consecutivos y rechaza datos ajenos a preferencias', async () => {
  const p = preparar();
  await Promise.all([
    p.servicio.guardar('nu-tema', 'claro'),
    p.servicio.guardar('nu-tema', 'oscuro'),
  ]);
  expect(p.plugin.set.mock.calls.map(([v]) => v.value)).toEqual(['claro', 'oscuro']);
  await expect(p.servicio.guardar('nu-tema', 'credencial-sintetica')).rejects.toThrow('no válida');
  expect(p.plugin.set).toHaveBeenCalledTimes(2);
});

it('no deja el arranque pendiente si el puente no responde', async () => {
  vi.useFakeTimers();
  const p = preparar(async () => new Promise(() => {}));
  const inicio = p.servicio.restaurar();
  await vi.advanceTimersByTimeAsync(1201);
  await inicio;
  expect(localStorage.getItem('nu-tema')).toBeNull();
});

it('un fallo nativo se puede volver a intentar y no refleja información del proveedor', async () => {
  const p = preparar();
  p.cargar.mockRejectedValueOnce(new Error('Información privada sintética'));
  await expect(p.servicio.guardar('nu-tema', 'claro')).rejects.toThrow(
    'Preferencias no disponibles',
  );
  await p.servicio.guardar('nu-tema', 'oscuro');
  expect(p.plugin.set).toHaveBeenCalledWith({ key: 'nu-tema', value: 'oscuro' });
});
