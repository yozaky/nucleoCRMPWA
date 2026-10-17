import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARGAR_ALMACEN_REFRESH, ES_NATIVO, RefreshStore } from './refresh-store.js';

const token = 'a'.repeat(43);
function preparar(nativo: boolean) {
  const almacen = {
    leer: vi.fn(async (): Promise<unknown> => token),
    guardar: vi.fn(async () => {}),
    borrar: vi.fn(async () => {}),
  };
  const cargar = vi.fn(async () => almacen);
  TestBed.configureTestingModule({
    providers: [
      { provide: ES_NATIVO, useValue: nativo },
      { provide: CARGAR_ALMACEN_REFRESH, useValue: cargar },
    ],
  });
  return { almacen, cargar, store: TestBed.inject(RefreshStore) };
}
afterEach(() => TestBed.resetTestingModule());

describe('almacén seguro de refresh', () => {
  it('no carga ni usa el plugin en web para ninguna operación', async () => {
    const { store, cargar } = preparar(false);
    expect(await store.leer()).toBeNull();
    await store.guardar(token);
    await store.borrar();
    expect(cargar).not.toHaveBeenCalled();
  });
  it('carga una vez y solo conserva el refresh opaco', async () => {
    const { store, cargar, almacen } = preparar(true);
    expect(await store.leer()).toBe(token);
    await store.guardar(token);
    await store.borrar();
    expect(cargar).toHaveBeenCalledOnce();
    expect(almacen.guardar).toHaveBeenCalledExactlyOnceWith(token);
    expect(almacen.borrar).toHaveBeenCalledOnce();
  });
  it('trata la ausencia como sesión no iniciada', async () => {
    const { store, almacen } = preparar(true);
    almacen.leer.mockResolvedValue(null);
    expect(await store.leer()).toBeNull();
  });
  it.each(['leer', 'guardar', 'borrar'] as const)(
    'oculta datos del error de %s sin usar otro almacenamiento',
    async (operacion) => {
      const { store, almacen } = preparar(true);
      almacen[operacion].mockRejectedValue(new Error('error privado del sistema'));
      await expect(
        operacion === 'guardar' ? store.guardar(token) : store[operacion](),
      ).rejects.toMatchObject({ code: 'ALMACEN_NO_DISPONIBLE' });
    },
  );
  it.each(['invalido', 123, { token }])('descarta una credencial corrupta', async (dato) => {
    const { store, almacen } = preparar(true);
    almacen.leer.mockResolvedValue(dato);
    await expect(store.leer()).rejects.toMatchObject({ code: 'ALMACEN_NO_DISPONIBLE' });
    expect(almacen.borrar).toHaveBeenCalledOnce();
  });
  it('permite volver a cargar si el plugin falló al iniciar', async () => {
    const { store, cargar } = preparar(true);
    cargar.mockRejectedValueOnce(new Error('no-mostrar'));
    await expect(store.leer()).rejects.toMatchObject({ code: 'ALMACEN_NO_DISPONIBLE' });
    expect(await store.leer()).toBe(token);
  });
});
