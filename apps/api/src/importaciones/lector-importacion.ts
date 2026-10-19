import {
  BadRequestException,
  HttpException,
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import {
  MAXIMO_ARCHIVO_IMPORTACION,
  MAXIMO_CELDA_IMPORTACION,
  MAXIMO_COLUMNAS_IMPORTACION,
  MAXIMO_FILAS_IMPORTACION,
} from 'shared';
import { comprobarXlsx } from './xlsx-seguro.js';

export interface CeldaImportacion {
  valor: string;
  tipo: 'texto' | 'numero' | 'booleano' | 'invalida';
}
export interface FilaImportacion {
  fila: number;
  celdas: CeldaImportacion[];
}
export interface ArchivoImportable {
  formato: 'csv' | 'xlsx';
  columnas: string[];
  filas: FilaImportacion[];
}
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class LectorImportacion {
  async leer(contenido: Buffer): Promise<ArchivoImportable> {
    if (contenido.length > MAXIMO_ARCHIVO_IMPORTACION)
      throw new PayloadTooLargeException('El archivo debe pesar como máximo 5 MiB.');
    if (!contenido.length) throw new BadRequestException('El archivo está vacío.');
    try {
      const tipo = await this.detectarTipo(contenido);
      if (tipo === MIME_XLSX) return await this.excel(contenido);
      if (tipo !== undefined)
        throw new UnsupportedMediaTypeException('Elige un archivo CSV UTF-8 o xlsx.');
      const texto = new TextDecoder('utf-8', { fatal: true }).decode(contenido);
      for (const caracter of texto) {
        const codigo = caracter.charCodeAt(0);
        if (codigo < 32 && ![9, 10, 13].includes(codigo))
          throw new UnsupportedMediaTypeException('Elige un archivo CSV UTF-8 o xlsx.');
      }
      return this.csv(texto);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      // Las bibliotecas pueden incluir valores del archivo en sus errores; no se propagan.
      throw new BadRequestException('No se pudo leer el archivo. Guárdalo como CSV UTF-8 o xlsx.');
    }
  }

  protected async detectarTipo(contenido: Buffer): Promise<string | undefined> {
    const { fileTypeFromBuffer } = await import('file-type');
    return (await fileTypeFromBuffer(contenido))?.mime;
  }

  private csv(texto: string): ArchivoImportable {
    // La detección automática de archivos cortos puede elegir coma si hay una fila final vacía.
    // Se compara solo la cabecera con el parser, sin implementar reglas propias de comillas.
    const candidatos = [',', ';', '\t'].map((delimiter) => ({
      delimiter,
      columnas: Papa.parse<string[]>(texto, { delimiter, preview: 1 }).data[0]?.length ?? 0,
    }));
    const maximo = Math.max(...candidatos.map((c) => c.columnas));
    const mejores = candidatos.filter((c) => c.columnas === maximo);
    if (maximo > 1 && mejores.length !== 1)
      throw new BadRequestException('Usa un solo separador en las cabeceras del CSV.');
    const delimiter = mejores[0]?.delimiter ?? ',';
    const filas: FilaImportacion[] = [];
    let posicion = 0;
    let fallo: HttpException | undefined;
    Papa.parse<string[]>(texto, {
      header: false,
      dynamicTyping: false,
      skipEmptyLines: false,
      delimiter,
      step: (resultado, parser) => {
        posicion++;
        if (resultado.errors.length) {
          fallo = new BadRequestException('Revisa las comillas y separadores del CSV.');
          parser.abort();
          return;
        }
        if (
          resultado.data.length > MAXIMO_COLUMNAS_IMPORTACION ||
          resultado.data.some((valor) => valor.length > MAXIMO_CELDA_IMPORTACION)
        ) {
          fallo = new PayloadTooLargeException(
            'El archivo excede el límite de columnas o caracteres por celda.',
          );
          parser.abort();
          return;
        }
        if (posicion > MAXIMO_FILAS_IMPORTACION + 2) {
          fallo = new PayloadTooLargeException('El archivo admite hasta 10,000 filas.');
          parser.abort();
          return;
        }
        if (resultado.data.every((v) => v.trim() === '')) return;
        filas.push({
          fila: posicion,
          celdas: resultado.data.map((valor) => ({ valor, tipo: 'texto' })),
        });
      },
    });
    if (fallo) throw fallo;
    return this.comprobar('csv', filas);
  }

  private async excel(contenido: Buffer): Promise<ArchivoImportable> {
    await comprobarXlsx(contenido);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(Uint8Array.from(contenido).buffer);
    const hoja = libro.worksheets[0];
    if (libro.worksheets.length !== 1 || !hoja || hoja.state !== 'visible')
      throw new BadRequestException('El libro debe tener una sola hoja visible.');
    if (
      hoja.rowCount > MAXIMO_FILAS_IMPORTACION + 1 ||
      hoja.columnCount > MAXIMO_COLUMNAS_IMPORTACION
    )
      throw new PayloadTooLargeException('El archivo admite hasta 10,000 filas y 50 columnas.');
    const filas: FilaImportacion[] = [];
    hoja.eachRow((fila, numero) => {
      const celdas: CeldaImportacion[] = [];
      for (let columna = 1; columna <= hoja.columnCount; columna++) {
        const celda = fila.getCell(columna);
        const v = celda.value;
        let dato: CeldaImportacion;
        if (v === null || v === undefined) dato = { valor: '', tipo: 'texto' };
        else if (typeof v === 'string') dato = { valor: v, tipo: 'texto' };
        else if (typeof v === 'number' && Number.isFinite(v))
          dato = { valor: String(v), tipo: 'numero' };
        else if (typeof v === 'boolean') dato = { valor: String(v), tipo: 'booleano' };
        else dato = { valor: '', tipo: 'invalida' };
        if (celda.isMerged || fila.hidden || hoja.getColumn(columna).hidden)
          dato = { valor: '', tipo: 'invalida' };
        celdas.push(dato);
      }
      if (celdas.every((c) => c.tipo === 'texto' && c.valor.trim() === '')) return;
      filas.push({ fila: numero, celdas });
    });
    return this.comprobar('xlsx', filas);
  }

  private comprobar(formato: 'csv' | 'xlsx', filas: FilaImportacion[]): ArchivoImportable {
    const cabecera = filas.shift();
    if (!cabecera || cabecera.fila !== 1 || cabecera.celdas.some((c) => c.tipo !== 'texto'))
      throw new BadRequestException('La primera fila debe contener cabeceras de texto.');
    const columnas = cabecera.celdas.map((c) => c.valor.trim());
    if (columnas.length > MAXIMO_COLUMNAS_IMPORTACION || filas.length > MAXIMO_FILAS_IMPORTACION)
      throw new PayloadTooLargeException('El archivo admite hasta 10,000 filas y 50 columnas.');
    if (
      columnas.some(
        (c) => !c || c.length > 200 || ['__proto__', 'prototype', 'constructor'].includes(c),
      ) ||
      new Set(columnas).size !== columnas.length
    )
      throw new BadRequestException(
        'Las cabeceras deben ser únicas, de texto y de hasta 200 caracteres.',
      );
    if (!filas.length)
      throw new BadRequestException('Agrega al menos una fila después de las cabeceras.');
    if (filas.some((f) => f.celdas.some((c) => c.valor.length > MAXIMO_CELDA_IMPORTACION)))
      throw new PayloadTooLargeException('Cada celda admite hasta 10,000 caracteres.');
    return { formato, columnas, filas };
  }
}
