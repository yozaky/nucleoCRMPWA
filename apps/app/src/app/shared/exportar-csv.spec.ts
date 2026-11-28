import { afterEach, describe, expect, it, vi } from 'vitest';
import { descargarCsv, generarContenidoCsv } from './exportar-csv.js';

describe('exportar-csv', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('escapa comillas y comas y antepone BOM UTF-8 para Excel', () => {
    const contenido = generarContenidoCsv(
      ['Nombre', 'Notas'],
      [['Abarrotes "El Sol", SA', 'Línea 1\nLínea 2']],
    );

    expect(contenido.charCodeAt(0)).toBe(0xfeff);
    expect(contenido).toContain('"Abarrotes ""El Sol"", SA",Línea 1 Línea 2');
  });

  it('dispara la descarga del archivo CSV con la extensión correcta', () => {
    let nombreDescarga = '';
    const clickSpy = vi.fn();

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba-csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreate(tagName);
      if (tagName === 'a') {
        Object.defineProperty(el, 'download', {
          set(v: string) {
            nombreDescarga = v;
          },
          get() {
            return nombreDescarga;
          },
        });
        el.click = clickSpy;
      }
      return el;
    });

    descargarCsv('clientes', ['Nombre'], [['María López']]);

    expect(nombreDescarga).toBe('clientes.csv');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});
