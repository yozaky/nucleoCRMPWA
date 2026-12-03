import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const raiz = fileURLToPath(new URL('../', import.meta.url));
export const TRAZO_HEX = 'M16,2.5L27.5,9.2L27.5,22.8L16,29.5L4.5,22.8L4.5,9.2Z';
export const TRAZO_N_IZQ = 'M9.5,11L13.4,13.2L13.4,22.5L9.5,20.3Z';
export const TRAZO_N_DER = 'M22.5,21L18.6,18.8L18.6,9.5L22.5,11.7Z';
export const TRAZO_N = 'M9.5,11L13.6,8.8L22.5,21L18.4,23.2Z';

/** @param {string} tokens @param {string} nombre */
function color(tokens, nombre) {
  const valor = tokens.match(new RegExp(`--nu-${nombre}:\\s*(#[a-f0-9]{6});`, 'i'))?.[1];
  if (!valor) throw new Error(`Falta el token de color ${nombre}.`);
  return valor;
}

/** @param {string} trazoColor @param {string} [transformacion] */
export function grupoMonogramaSvg(trazoColor, transformacion = '') {
  const atr = transformacion ? ` transform="${transformacion}"` : '';
  return (
    `<g${atr}>` +
    `<path d="${TRAZO_HEX}" fill="none" stroke="${trazoColor}" stroke-opacity="0.34" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="${TRAZO_N_IZQ}" fill="${trazoColor}" fill-opacity="0.68"/>` +
    `<path d="${TRAZO_N_DER}" fill="${trazoColor}" fill-opacity="0.46"/>` +
    `<path d="${TRAZO_N}" fill="${trazoColor}"/>` +
    `</g>`
  );
}

/** @param {string} tokens @param {boolean} maskable */
export function svgIcono(tokens, maskable = false) {
  const primario = color(tokens, 'primary');
  const sobrePrimario = color(tokens, 'on-primary');
  // La marca maskable cabe completa en el círculo central del 80 %.
  const transformacion = maskable
    ? 'translate(4.48 4.48) scale(.72)'
    : 'translate(2.56 2.56) scale(.84)';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${primario}"/>${grupoMonogramaSvg(sobrePrimario, transformacion)}</svg>\n`;
}

export async function generarIconos() {
  const tokens = await readFile(path.join(raiz, 'apps/app/src/theme/tokens.css'), 'utf8');
  const destino = path.join(raiz, 'apps/app/public');
  await mkdir(path.join(destino, 'icons'), { recursive: true });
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
