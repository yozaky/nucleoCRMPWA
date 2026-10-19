import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { crearId } from '../packages/shared/dist/index.js';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
/** @type {typeof import('../apps/api/src/importaciones/lector-importacion.js')} */
const { LectorImportacion } = requireApi('./dist/importaciones/lector-importacion.js');
/** @type {typeof import('../apps/api/src/importaciones/procesador-importacion.js')} */
const { ProcesadorImportacion } = requireApi('./dist/importaciones/procesador-importacion.js');
/** @type {typeof import('../apps/api/src/importaciones/plantillas-importacion.js')} */
const { plantillaImportacion } = requireApi('./dist/importaciones/plantillas-importacion.js');
/** @type {typeof import('../apps/api/node_modules/exceljs', {with:{'resolution-mode':'require'}})} */
const ExcelJS = requireApi('exceljs');
const catalogos = {
  unidades: [{ id: crearId(), clave_sat: 'H87' }],
  impuestos: [{ id: crearId(), clave: 'iva_16' }],
};

test('el lector compilado detecta CSV/xlsx reales y valida 200 filas con diez errores en cada formato', async () => {
  const filas = Array.from({ length: 200 }, (_, i) => [
    `Cliente ${i}`,
    i % 20 === 0 ? 'correo-privado-sintetico' : `cliente${i}@ejemplo.invalid`,
    '00123',
  ]);
  const cabecera = ['Nombre', 'Correo', 'CP'];
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('Datos').addRows([cabecera, ...filas]);
  const csv = Buffer.from([cabecera, ...filas].map((f) => f.join(',')).join('\n'));
  const xlsx = Buffer.from(await libro.xlsx.writeBuffer());
  for (const [formato, contenido] of /** @type {const} */ ([
    ['csv', csv],
    ['xlsx', xlsx],
  ])) {
    const r = await new ProcesadorImportacion(new LectorImportacion()).validar(contenido, {
      tipo: 'clientes',
      mapeo_columnas: { Nombre: 'nombre', Correo: 'correo', CP: 'cp_fiscal' },
    });
    assert.equal(r.formato, formato);
    assert.deepEqual(
      [r.total_filas, r.filas_ok, r.filas_error, r.muestra.length],
      [200, 190, 10, 20],
    );
    assert.ok(
      r.filas
        .filter((f) => f.datos)
        .every((f) => f.datos && 'cp_fiscal' in f.datos && f.datos.cp_fiscal === '00123'),
    );
    assert.equal(
      JSON.stringify(r.filas.filter((f) => !f.datos)).includes('correo-privado-sintetico'),
      false,
    );
  }
});

test('la detección real rechaza PDF, PNG, ZIP genérico y bytes no textuales', async () => {
  const lector = new LectorImportacion();
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('Datos').addRows([['Nombre'], ['Cliente']]);
  const xlsx = Buffer.from(await libro.xlsx.writeBuffer());
  // Retirar el marcador del libro conserva un ZIP válido pero deja de ser un xlsx.
  const zip = Buffer.from(xlsx);
  const buscar = Buffer.from('xl/workbook.xml');
  for (let i = zip.indexOf(buscar); i >= 0; i = zip.indexOf(buscar, i + buscar.length))
    zip.set(Buffer.from('xl/workbool.xml'), i);
  for (const contenido of [
    Buffer.from('%PDF-1.7\nArchivo sintético'),
    Buffer.from('89504e470d0a1a0a0000000049454e44ae426082', 'hex'),
    zip,
    Buffer.from([0, 1, 2, 3]),
  ]) {
    await assert.rejects(lector.leer(contenido));
  }
});

test('el preflight rechaza tamaños falsificados y entradas cifradas del ZIP', async () => {
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('Datos').addRows([['Nombre'], ['Cliente']]);
  const original = Buffer.from(await libro.xlsx.writeBuffer());
  let posicion = original.indexOf(Buffer.from('504b0102', 'hex'));
  assert.ok(posicion >= 0);
  // Se elige una entrada comprimida: las carpetas vacías ya fallan en la validación temprana de yauzl.
  while (original.readUInt16LE(posicion + 10) !== 8) {
    posicion +=
      46 +
      original.readUInt16LE(posicion + 28) +
      original.readUInt16LE(posicion + 30) +
      original.readUInt16LE(posicion + 32);
    assert.equal(original.readUInt32LE(posicion), 0x02014b50);
  }
  const gigante = Buffer.from(original);
  gigante.writeUInt32LE(9 * 1024 * 1024, posicion + 24);
  await assert.rejects(new LectorImportacion().leer(gigante), { status: 413 });
  const cifrado = Buffer.from(original);
  cifrado.writeUInt16LE(cifrado.readUInt16LE(posicion + 8) | 1, posicion + 8);
  await assert.rejects(new LectorImportacion().leer(cifrado), { status: 400 });
});

test('el preflight rechaza nombres duplicados antes de que ExcelJS elija una copia', async () => {
  const libro = new ExcelJS.Workbook();
  libro.addWorksheet('Datos').addRows([['Nombre'], ['Cliente']]);
  libro.addWorksheet('Otra').addRows([['Nombre'], ['Otro']]);
  const entrada = Buffer.from(await libro.xlsx.writeBuffer());
  const buscar = Buffer.from('xl/worksheets/sheet2.xml');
  for (let i = entrada.indexOf(buscar); i >= 0; i = entrada.indexOf(buscar, i + buscar.length))
    entrada.set(Buffer.from('xl/worksheets/sheet1.xml'), i);
  await assert.rejects(new LectorImportacion().leer(entrada), { status: 400 });
});

test('ambas plantillas se leen con detección real y claves públicas de catálogo', async () => {
  for (const tipo of /** @type {const} */ (['clientes', 'productos'])) {
    const plantilla = plantillaImportacion(tipo);
    const r = await new ProcesadorImportacion(new LectorImportacion()).validar(
      plantilla.contenido,
      { tipo, mapeo_columnas: plantilla.mapeo_columnas },
      catalogos,
    );
    assert.deepEqual([r.filas_ok, r.filas_error], [1, 0]);
  }
});
