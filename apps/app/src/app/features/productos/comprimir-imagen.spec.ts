import { afterEach, expect, it, vi } from 'vitest';
import { comprimirImagen } from './comprimir-imagen.js';
afterEach(() => vi.unstubAllGlobals());
it('rechaza formatos y tamaños antes de intentar decodificar', async () => {
  const decode = vi.fn();
  vi.stubGlobal('createImageBitmap', decode);
  for (const f of [
    new File(['<svg/>'], 'foto.svg', { type: 'image/svg+xml' }),
    new File([], 'vacia.jpg', { type: 'image/jpeg' }),
    new File([new Uint8Array(21 * 1024 * 1024)], 'grande.jpg', { type: 'image/jpeg' }),
  ])
    await expect(comprimirImagen(f)).rejects.toThrow('JPEG, PNG o WebP');
  expect(decode).not.toHaveBeenCalled();
});
it('explica la imagen dañada sin reflejar información interna del decodificador', async () => {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockRejectedValue(new Error('metadatos privados sintéticos')),
  );
  await expect(comprimirImagen(new File(['x'], 'roto.png', { type: 'image/png' }))).rejects.toThrow(
    'No se pudo leer la imagen. Prueba con otro archivo',
  );
});
it('libera el bitmap y rechaza dimensiones excesivas', async () => {
  const cerrar = vi.fn();
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockResolvedValue({ width: 10000, height: 5000, close: cerrar }),
  );
  await expect(
    comprimirImagen(new File(['x'], 'grande.jpg', { type: 'image/jpeg' })),
  ).rejects.toThrow('40 megapíxeles');
  expect(cerrar).toHaveBeenCalledOnce();
});
