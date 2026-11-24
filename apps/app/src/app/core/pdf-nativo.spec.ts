import { expect, it, vi } from 'vitest';
import {
  cargarPuertoPdfNativo,
  compartirExportacionNativa,
  compartirPdfNativo,
  limpiarPdfNativos,
  type PuertoPdfNativo,
} from './pdf-nativo.js';
const archivo = {
  contenido: new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' }),
  nombre: '../NV-000001.pdf',
};
function preparar() {
  return {
    escribir: vi.fn(async (ruta: string, datos: string) => {
      void datos;
      return 'file:///cache/' + ruta;
    }),
    retirar: vi.fn(async (ruta: string) => {
      void ruta;
    }),
    limpiar: vi.fn(async () => {}),
    compartir: vi.fn(async (uri: string): Promise<'compartido' | 'cancelado'> => {
      void uri;
      return 'compartido';
    }),
  } satisfies PuertoPdfNativo;
}

it('comparte un PDF validado desde caché privada con ruta y nombre acotados', async () => {
  const p = preparar();
  await expect(compartirPdfNativo(archivo, () => true, p)).resolves.toBe('compartido');
  const [ruta, datos] = p.escribir.mock.calls[0]!;
  expect(ruta).toMatch(/^nucleo-pdf\/[0-9a-f-]{36}-___NV-000001.pdf$/);
  expect(atob(datos)).toBe('%PDF-1.7\n%%EOF');
  expect(p.compartir).toHaveBeenCalledWith('file:///cache/' + ruta);
  // El receptor puede seguir leyendo después de volver del selector.
  expect(p.retirar).not.toHaveBeenCalled();
});

it('comparte la copia del negocio con nombre JSON y conserva el texto UTF-8', async () => {
  const p = preparar();
  const texto = '{"datos":"Cotización sintética"}';
  const json = new Blob([texto], { type: 'application/json' });
  await expect(compartirExportacionNativa(json, () => true, p)).resolves.toBe('compartido');
  const [ruta, datos] = p.escribir.mock.calls[0]!;
  expect(ruta).toMatch(/^nucleo-pdf\/[0-9a-f-]{36}-datos-del-negocio.json$/);
  expect(
    new TextDecoder().decode(Uint8Array.from(atob(datos), (letra) => letra.charCodeAt(0))),
  ).toBe(texto);
  expect(p.compartir).toHaveBeenCalledWith('file:///cache/' + ruta, {
    title: 'Datos del negocio',
    dialogTitle: 'Compartir copia de datos',
  });
});

it('no escribe ni abre el selector para una vista retirada o un binario inválido', async () => {
  const p = preparar();
  await expect(compartirPdfNativo(archivo, () => false, p)).resolves.toBe('cancelado');
  await expect(
    compartirPdfNativo({ ...archivo, contenido: new Blob(['no pdf']) }, () => true, p),
  ).rejects.toThrow('No se pudo compartir');
  expect(p.escribir).not.toHaveBeenCalled();
  expect(p.compartir).not.toHaveBeenCalled();
});

it('cerrar sesión durante una escritura impide compartir y retira el archivo tardío', async () => {
  const p = preparar();
  let resolver: (uri: string) => void = () => {};
  p.escribir.mockImplementation(
    () =>
      new Promise((r) => {
        resolver = r;
      }),
  );
  const intento = compartirPdfNativo(archivo, () => true, p);
  await vi.waitFor(() => expect(p.escribir).toHaveBeenCalledOnce());
  await limpiarPdfNativos(true, p);
  resolver('file:///cache/sintetico.pdf');
  await expect(intento).resolves.toBe('cancelado');
  expect(p.compartir).not.toHaveBeenCalled();
  expect(p.retirar).toHaveBeenCalledOnce();
});

it('cancelar o fallar el selector retira la copia temporal sin iniciar otra acción', async () => {
  const p = preparar();
  p.compartir.mockResolvedValueOnce('cancelado');
  await expect(compartirPdfNativo(archivo, () => true, p)).resolves.toBe('cancelado');
  p.compartir.mockRejectedValueOnce(new Error('Información privada sintética'));
  await expect(compartirPdfNativo(archivo, () => true, p)).rejects.toThrow('No se pudo compartir');
  expect(p.retirar).toHaveBeenCalledTimes(2);
});

it('la limpieza web no carga archivos nativos y un fallo de retiro usa diagnóstico genérico', async () => {
  const p = preparar();
  await limpiarPdfNativos(false, p);
  expect(p.limpiar).not.toHaveBeenCalled();
  p.limpiar.mockRejectedValueOnce(new Error('Información privada sintética'));
  await expect(limpiarPdfNativos(true, p)).rejects.toThrow('No se pudieron retirar');
});

it('la fábrica real resuelve un puerto plano sin pedir permisos ni compartir archivos', async () => {
  const p = await cargarPuertoPdfNativo();
  expect('then' in p).toBe(false);
  expect(typeof p.escribir).toBe('function');
});
