import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const raiz = fileURLToPath(new URL('../', import.meta.url));
export const TRAZO_N = 'M5 27V5h5l12 15V5h5v22h-5L10 12v15Z';

/** @param {string} tokens @param {string} nombre */
function color(tokens, nombre) {
  const valor = tokens.match(new RegExp(`--nu-${nombre}:\\s*(#[a-f0-9]{6});`, 'i'))?.[1];
  if (!valor) throw new Error(`Falta el token de color ${nombre}.`);
  return valor;
}

/** @param {string} tokens @param {boolean} maskable */
export function svgIcono(tokens, maskable = false) {
  const fondo = color(tokens, 'bg');
  const primario = color(tokens, 'primary');
  // La marca maskable cabe completa en el círculo central del 80 %.
  const transformacion = maskable ? 'translate(4.48 4.48) scale(.72)' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${fondo}"/><path d="${TRAZO_N}" transform="${transformacion}" fill="${primario}"/></svg>\n`;
}

export async function generarIconos() {
  const tokens = await readFile(path.join(raiz, 'apps/app/src/theme/tokens.css'), 'utf8');
  const destino = path.join(raiz, 'apps/app/public');
  await mkdir(path.join(destino, 'icons'), { recursive: true });
  await writeFile(path.join(destino, 'favicon.svg'), svgIcono(tokens));
  const rutaManifest = path.join(destino, 'manifest.webmanifest');
  const manifest = JSON.parse(await readFile(rutaManifest, 'utf8'));
  manifest.background_color = color(tokens, 'bg');
  manifest.theme_color = color(tokens, 'bg');
  await writeFile(rutaManifest, `${JSON.stringify(manifest, null, 2)}\n`);
  for (const [nombre, tamano, maskable] of /** @type {const} */ ([
    ['icon-192.png', 192, false],
    ['icon-512.png', 512, false],
    ['icon-maskable-512.png', 512, true],
    ['apple-touch-icon.png', 180, false],
  ])) {
    await sharp(Buffer.from(svgIcono(tokens, maskable)))
      .resize(tamano, tamano)
      .png()
      .toFile(path.join(destino, 'icons', nombre));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await generarIconos();
  console.log('Iconos de Núcleo generados desde el monograma y los tokens.');
}
