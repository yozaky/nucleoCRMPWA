import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directoriosExcluidos = new Set([
  '.git',
  '.angular',
  'node_modules',
  'dist',
  'generated',
  'capturas',
  'tmp',
  'coverage',
  'www',
  'build',
  '.gradle',
]);
const archivosExcluidos = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
]);
const extensionesBinarias = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.mp3',
  '.mp4',
  '.wav',
  '.ogg',
  '.webm',
  '.zip',
  '.jar',
  '.gz',
  '.tar',
  '.7z',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.wasm',
  '.apk',
  '.aab',
  '.jks',
  '.keystore',
  '.sqlite',
  '.db',
  '.xlsx',
  '.docx',
  '.pptx',
]);
const presentacionEmoji = /\p{Emoji_Presentation}/u;
const rangosProhibidos = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u;
// Las flechas sin selector de presentación conservan su uso tipográfico.
const flechasPermitidas =
  /[\u2190-\u21FF\u2794\u2798-\u27AF\u27B1-\u27BE\u27F0-\u27FF\u2900-\u297F\u2B05-\u2B07]/u;
const decoder = new TextDecoder('utf-8', { fatal: true });

/** @typedef {{ linea: number, columna: number, codigo: string }} Coincidencia */
/** @typedef {Coincidencia & { archivo: string }} Hallazgo */

/**
 * Devuelve ubicaciones y puntos Unicode; nunca incluye el contenido de la línea.
 * @param {string} contenido
 * @returns {Coincidencia[]}
 */
export function encontrarEmojis(contenido) {
  /** @type {Coincidencia[]} */
  const encontrados = [];
  for (const [indiceLinea, linea] of contenido.split('\n').entries()) {
    const caracteres = Array.from(linea);
    for (const [indice, caracter] of caracteres.entries()) {
      if (caracter === '\uFE0F' && indice > 0) continue;
      const selector = caracteres[indice + 1] === '\uFE0F' || caracter === '\uFE0F';
      const prohibido = presentacionEmoji.test(caracter) || rangosProhibidos.test(caracter);
      if (!selector && (!prohibido || flechasPermitidas.test(caracter))) continue;
      const punto = caracter.codePointAt(0);
      if (punto === undefined) continue;
      encontrados.push({
        linea: indiceLinea + 1,
        columna: indice + 1,
        codigo: `U+${punto.toString(16).toUpperCase().padStart(4, '0')}${selector && caracter !== '\uFE0F' ? ' U+FE0F' : ''}`,
      });
    }
  }
  return encontrados;
}

/** @param {string} nombre */
function archivoExcluido(nombre) {
  const normalizado = nombre.toLowerCase();
  return (
    archivosExcluidos.has(normalizado) ||
    (normalizado.startsWith('.env') && normalizado !== '.env.example') ||
    extensionesBinarias.has(path.extname(normalizado))
  );
}

/**
 * Omite enlaces simbólicos, dependencias, secretos, artefactos y datos binarios.
 * Las rutas explícitas se resuelven contra el directorio de trabajo.
 * @param {string[]} rutas
 * @returns {Promise<{ revisados: number, hallazgos: Hallazgo[] }>}
 */
export async function revisarRutas(rutas = [raiz]) {
  /** @type {Set<string>} */
  const visitados = new Set();
  /** @type {Hallazgo[]} */
  const hallazgos = [];
  let revisados = 0;

  /** @param {string} ruta */
  async function visitar(ruta) {
    const absoluta = path.resolve(ruta);
    const nombre = path.basename(absoluta);
    if (directoriosExcluidos.has(nombre.toLowerCase()) || archivoExcluido(nombre)) return;
    if (visitados.has(absoluta)) return;
    visitados.add(absoluta);
    const estado = await lstat(absoluta);
    if (estado.isSymbolicLink()) return;
    if (estado.isDirectory()) {
      const entradas = await readdir(absoluta);
      for (const entrada of entradas.sort()) await visitar(path.join(absoluta, entrada));
      return;
    }
    if (!estado.isFile()) return;
    const bytes = await readFile(absoluta);
    if (bytes.includes(0)) return;
    let contenido;
    try {
      contenido = decoder.decode(bytes);
    } catch {
      return;
    }
    revisados += 1;
    const archivo = path.relative(process.cwd(), absoluta) || nombre;
    hallazgos.push(...encontrarEmojis(contenido).map((hallazgo) => ({ archivo, ...hallazgo })));
  }

  for (const ruta of rutas) await visitar(ruta);
  return { revisados, hallazgos };
}

/** @param {string[]} argumentos */
async function main(argumentos) {
  if (argumentos.includes('--help')) {
    console.log('Uso: node scripts/check-no-emoji.mjs [archivo o carpeta ...]');
    return;
  }
  try {
    const resultado = await revisarRutas(argumentos.length > 0 ? argumentos : [raiz]);
    for (const hallazgo of resultado.hallazgos) {
      console.error(
        `${hallazgo.archivo}:${hallazgo.linea}:${hallazgo.columna}: carácter no permitido (${hallazgo.codigo}).`,
      );
    }
    if (resultado.hallazgos.length > 0) {
      console.error(`Se encontraron ${resultado.hallazgos.length} caracteres no permitidos.`);
      process.exitCode = 1;
    } else {
      console.log(`Sin emojis en ${resultado.revisados} archivos de texto.`);
    }
  } catch {
    console.error(
      'No se pudo revisar una ruta. Comprueba que exista y tengas permiso para leerla.',
    );
    process.exitCode = 1;
  }
}

const entrada = process.argv[1];
if (entrada && path.resolve(entrada) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
