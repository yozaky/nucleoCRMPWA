import { afterEach, expect, it, vi } from 'vitest';
import { retirarSplash } from './splash-nativo.js';

afterEach(() => vi.useRealTimers());
it('web no carga SplashScreen', async () => {
  const cargar = vi.fn();
  await retirarSplash(false, false, cargar);
  expect(cargar).not.toHaveBeenCalled();
});
it.each([true, false])(
  'retira la pantalla al abrir respetando movimiento reducido: %s',
  async (reducir) => {
    const retirar = vi.fn(async () => {});
    await retirarSplash(true, reducir, async () => retirar);
    expect(retirar).toHaveBeenCalledOnce();
    expect(retirar).toHaveBeenCalledWith(reducir ? 0 : 150);
  },
);
it('un error o un puente sin respuesta no oculta el diagnóstico de arranque', async () => {
  await expect(
    retirarSplash(true, false, async () => {
      throw new Error('Fallo sintético');
    }),
  ).resolves.toBeUndefined();
  vi.useFakeTimers();
  const pendiente = retirarSplash(true, false, () => new Promise(() => {}));
  await vi.advanceTimersByTimeAsync(1001);
  await pendiente;
});
