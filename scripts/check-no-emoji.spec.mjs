import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { encontrarEmojis, revisarRutas } from './check-no-emoji.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(raiz, 'scripts', 'check-no-emoji.mjs');

/**
 * @param {import('node:test').TestContext} contexto
 * @returns {Promise<string>}
 */
async function crearDirectorio(contexto) {
  const temporales = path.join(raiz, 'tmp');
  await mkdir(temporales, { recursive: true });
  const directorio = await mkdtemp(path.join(temporales, 'check-no-emoji-'));
  contexto.after(async () => {
    const relativa = path.relative(temporales, directorio);
    assert.ok(relativa && !relativa.startsWith('..') && !path.isAbsolute(relativa));
    await rm(directorio, { recursive: true, force: true });
  });
  return directorio;
}

test('permite español, números, símbolos tipográficos y flechas sin selector', () => {
  assert.deepEqual(encontrarEmojis('México: $1,234.50 © ® ™ → ← ↔ \u27A1 \u2B05'), []);
});

test('detecta presentación, rangos prohibidos y selector incluso en símbolos permitidos', () => {
  const caracteres = ['\u{1F600}', '\u2600', '\u2701', '\u{1F000}', '©\uFE0F', '→\uFE0F'];
  for (const caracter of caracteres) {
    assert.equal(encontrarEmojis(caracter).length, 1);
  }
  assert.deepEqual(encontrarEmojis('Primera línea\nA \u{1F600}'), [
    { linea: 2, columna: 3, codigo: 'U+1F600' },
  ]);
});

test('recorre carpetas y excluye secretos, lockfiles, capturas, dependencias y binarios', async (contexto) => {
  const directorio = await crearDirectorio(contexto);
  for (const carpeta of [
    'apps',
    'packages',
    'docs',
    'scripts',
    'infra',
    'node_modules',
    'dist',
    'capturas',
    '.git',
    'tmp',
  ]) {
    await mkdir(path.join(directorio, carpeta));
    await writeFile(path.join(directorio, carpeta, 'archivo.txt'), '\u{1F600}');
  }
  for (const archivo of [
    '.env',
    '.env.local',
    'pnpm-lock.yaml',
    'package-lock.json',
    'imagen.png',
  ]) {
    await writeFile(path.join(directorio, archivo), '\u{1F600}');
  }
  await writeFile(path.join(directorio, 'datos.bin'), Buffer.from([0, 0xf0, 0x9f, 0x98, 0x80]));
  await writeFile(path.join(directorio, 'archivo.dat'), Buffer.from([0xff, 0xfe, 0xfd]));
  await writeFile(path.join(directorio, '.env.example'), 'APP_ORIGIN=http://localhost:8100');
  await writeFile(path.join(directorio, 'README.md'), 'Texto válido.');
  const resultado = await revisarRutas([directorio, path.join(directorio, 'docs')]);
  assert.equal(resultado.hallazgos.length, 5);
  assert.equal(resultado.revisados, 7);
  const secreto = await revisarRutas([path.join(directorio, '.env')]);
  assert.equal(secreto.revisados, 0);
});

test('la CLI rechaza un archivo con emoji sin imprimir su contenido', async (contexto) => {
  const directorio = await crearDirectorio(contexto);
  const archivo = path.join(directorio, 'prueba.txt');
  await writeFile(archivo, 'Texto de prueba que no debe imprimirse: \u{1F600}');
  const resultado = spawnSync(process.execPath, [script, archivo], { encoding: 'utf8' });
  assert.equal(resultado.status, 1);
  assert.match(resultado.stderr, /U\+1F600/);
  assert.doesNotMatch(resultado.stderr, /Texto de prueba/);
  assert.doesNotMatch(resultado.stderr, /\u{1F600}/u);
});

test('la CLI acepta texto válido y falla cuando no existe la ruta', async (contexto) => {
  const directorio = await crearDirectorio(contexto);
  const archivo = path.join(directorio, 'prueba.txt');
  await writeFile(archivo, 'Texto válido © →');
  const correcto = spawnSync(process.execPath, [script, archivo], { encoding: 'utf8' });
  assert.equal(correcto.status, 0);
  assert.match(correcto.stdout, /Sin emojis en 1 archivos/);
  const faltante = spawnSync(process.execPath, [script, path.join(directorio, 'no-existe.txt')], {
    encoding: 'utf8',
  });
  assert.equal(faltante.status, 1);
  assert.match(faltante.stderr, /No se pudo revisar/);
});
