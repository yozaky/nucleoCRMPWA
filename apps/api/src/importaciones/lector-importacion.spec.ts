import { describe, expect, it } from '@jest/globals';
import ExcelJS from 'exceljs';
import { LectorImportacion } from './lector-importacion.js';
import {
  MAXIMO_ARCHIVO_IMPORTACION,
  MAXIMO_CELDA_IMPORTACION,
  MAXIMO_FILAS_IMPORTACION,
} from 'shared';

class LectorControlado extends LectorImportacion {
  mime: string | undefined;
  protected override async detectarTipo(): Promise<string | undefined> {
    return this.mime;
  }
}
async function libro(filas: ExcelJS.CellValue[][], otraHoja = false): Promise<Buffer> {
  const documento = new ExcelJS.Workbook();
  documento.addWorksheet('Datos').addRows(filas);
  if (otraHoja) documento.addWorksheet('Otra');
  return Buffer.from(await documento.xlsx.writeBuffer());
}
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('LectorImportacion', () => {
  it.each([',', ';', '\t'])(
    'lee UTF-8 con separador %s, comillas, BOM y ceros',
    async (separador) => {
      const lector = new LectorControlado();
      const entrada = `\uFEFFNombre${separador}CP\r\n"Cliente, sintético"${separador}00123\r\n`;
      const r = await lector.leer(Buffer.from(entrada));
      expect(r.formato).toBe('csv');
      expect(r.columnas).toEqual(['Nombre', 'CP']);
      expect(r.filas).toEqual([
        {
          fila: 2,
          celdas: [
            { valor: 'Cliente, sintético', tipo: 'texto' },
            { valor: '00123', tipo: 'texto' },
          ],
        },
      ]);
    },
  );
  it('conserva ordinales de registros, saltos dentro de comillas y filas incompletas para el reporte', async () => {
    const r = await new LectorControlado().leer(
      Buffer.from('Nombre,Correo\n\n"Cliente\nsintético",a@ejemplo.invalid\nOtro'),
    );
    expect(r.filas.map((f) => f.fila)).toEqual([3, 4]);
    expect(r.filas[0]?.celdas[0]?.valor).toBe('Cliente\nsintético');
    expect(r.filas[1]?.celdas).toHaveLength(1);
  });
  it.each([
    'Nombre,Nombre\nA,B',
    'Nombre,\nA,B',
    '\nNombre\nA',
    'Nombre\n',
    'constructor\nA',
    'Nombre,Correo\n"sin cierre,B',
  ])('rechaza cabecera o CSV inválido sin exponer contenido', async (texto) => {
    await expect(new LectorControlado().leer(Buffer.from(texto))).rejects.toMatchObject({
      status: 400,
    });
  });
  it.each([Buffer.alloc(0), Buffer.from([0xff, 0xfe, 0x41]), Buffer.from('Nombre\n\u0000')])(
    'rechaza vacío, UTF-8 inválido o binario',
    async (contenido) => {
      await expect(new LectorControlado().leer(contenido)).rejects.toHaveProperty('status');
    },
  );
  it.each([
    Buffer.alloc(MAXIMO_ARCHIVO_IMPORTACION + 1),
    Buffer.from('Nombre\n' + 'a'.repeat(MAXIMO_CELDA_IMPORTACION + 1)),
    Buffer.from(Array.from({ length: 51 }, (_, i) => `Columna ${i}`).join(',') + '\nA'),
    Buffer.from('Nombre\n' + 'A\n'.repeat(MAXIMO_FILAS_IMPORTACION + 1)),
  ])('rechaza tamaño, celda, columnas o filas fuera de límite', async (contenido) => {
    await expect(new LectorControlado().leer(contenido)).rejects.toMatchObject({ status: 413 });
  });
  it('lee valores escalares de Excel y marca fórmulas, fechas y vínculos sin su contenido', async () => {
    const lector = new LectorControlado();
    lector.mime = MIME_XLSX;
    const datos = await libro([
      ['Nombre', 'Precio', 'CP', 'Permiso'],
      ['Cliente', 19.99, '00123', true],
      [{ formula: '1+1', result: 2 }, 1, '00123', false],
      [new Date('2026-10-19T12:00:00Z'), 1, '00123', false],
      [{ text: 'dato privado sintético', hyperlink: 'https://ejemplo.invalid' }, 1, '00123', false],
    ]);
    const r = await lector.leer(datos);
    expect(r.filas[0]?.celdas.map((c) => [c.valor, c.tipo])).toEqual([
      ['Cliente', 'texto'],
      ['19.99', 'numero'],
      ['00123', 'texto'],
      ['true', 'booleano'],
    ]);
    expect(r.filas.slice(1).map((f) => f.celdas[0])).toEqual(
      Array(3).fill({ valor: '', tipo: 'invalida' }),
    );
    expect(JSON.stringify(r)).not.toContain('dato privado sintético');
  });
  it('rechaza libros con más de una hoja', async () => {
    const lector = new LectorControlado();
    lector.mime = MIME_XLSX;
    await expect(lector.leer(await libro([['Nombre'], ['Cliente']], true))).rejects.toMatchObject({
      status: 400,
    });
  });
  it('bloquea expansión de ZIP antes de cargar un libro grande', async () => {
    const lector = new LectorControlado();
    lector.mime = MIME_XLSX;
    const datos = await libro([['Nombre'], ['x'.repeat(8 * 1024 * 1024 + 1)]]);
    expect(datos.length).toBeLessThan(MAXIMO_ARCHIVO_IMPORTACION);
    await expect(lector.leer(datos)).rejects.toMatchObject({ status: 413 });
  });
  it('admite exactamente 10,000 filas de CSV con salto final', async () => {
    const r = await new LectorControlado().leer(
      Buffer.from('Nombre\n' + 'Cliente\n'.repeat(MAXIMO_FILAS_IMPORTACION)),
    );
    expect(r.filas).toHaveLength(MAXIMO_FILAS_IMPORTACION);
    expect(r.filas.at(-1)?.fila).toBe(MAXIMO_FILAS_IMPORTACION + 1);
  });
  it('marca celdas ocultas o combinadas y rechaza una hoja oculta', async () => {
    const documento = new ExcelJS.Workbook();
    const hoja = documento.addWorksheet('Datos');
    hoja.addRows([
      ['Nombre', 'Correo'],
      ['Cliente', 'a@ejemplo.invalid'],
      ['Otro', 'b@ejemplo.invalid'],
    ]);
    hoja.getRow(2).hidden = true;
    hoja.mergeCells('A3:B3');
    const lector = new LectorControlado();
    lector.mime = MIME_XLSX;
    const r = await lector.leer(Buffer.from(await documento.xlsx.writeBuffer()));
    expect(r.filas.every((f) => f.celdas.every((c) => c.tipo === 'invalida'))).toBe(true);
    hoja.state = 'hidden';
    await expect(
      lector.leer(Buffer.from(await documento.xlsx.writeBuffer())),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('no confía en un MIME arbitrario y no propaga errores del decodificador', async () => {
    const lector = new LectorControlado();
    lector.mime = 'application/pdf';
    await expect(lector.leer(Buffer.from('dato privado sintético'))).rejects.toMatchObject({
      status: 415,
    });
    lector.mime = MIME_XLSX;
    const fallo: unknown = await lector
      .leer(Buffer.from('dato privado sintético'))
      .catch((e: unknown) => e);
    expect(fallo).toMatchObject({ status: 400 });
    expect(JSON.stringify(fallo)).not.toContain('dato privado sintético');
  });
});
