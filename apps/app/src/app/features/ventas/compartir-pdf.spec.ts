import { afterEach, expect, it, vi } from 'vitest';
import { compartirPdf, descargarPdf } from './compartir-pdf.js';
const archivo = {
  contenido: new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }),
  nombre: 'COT-000042.pdf',
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('comparte un archivo PDF y conserva el nombre', async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { canShare: () => true, share });
  await expect(compartirPdf(archivo)).resolves.toBe('compartido');
  const datos = share.mock.calls[0]![0] as ShareData;
  expect(datos.files?.[0]?.name).toBe('COT-000042.pdf');
  expect(datos.files?.[0]?.type).toBe('application/pdf');
});
it('cancelar el selector no descarga ni muestra error', async () => {
  vi.stubGlobal('navigator', {
    canShare: () => true,
    share: vi.fn().mockRejectedValue(new DOMException('Cancelado', 'AbortError')),
  });
  await expect(compartirPdf(archivo)).resolves.toBe('cancelado');
});
it('si falla compartir permite ofrecer descarga sin iniciar otra acción', async () => {
  vi.stubGlobal('navigator', {
    canShare: () => true,
    share: vi.fn().mockRejectedValue(new Error('Falló')),
  });
  await expect(compartirPdf(archivo)).rejects.toThrow('Puedes descargarlo');
});
it('descarga con nombre seguro, retira el enlace y libera la URL', () => {
  vi.useFakeTimers();
  const crear = vi.fn(() => 'blob:sintetico'),
    revocar = vi.fn(),
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('___COT.pdf');
      expect(this.href).toBe('blob:sintetico');
    });
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL: crear, revokeObjectURL: revocar }),
  );
  descargarPdf({ ...archivo, nombre: '../COT.pdf' });
  expect(click).toHaveBeenCalledOnce();
  expect(document.querySelector('a[download]')).toBeNull();
  vi.runAllTimers();
  expect(revocar).toHaveBeenCalledWith('blob:sintetico');
});
