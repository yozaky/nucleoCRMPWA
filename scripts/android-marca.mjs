import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TRAZO_HEX,
  TRAZO_N,
  TRAZO_N_DER,
  TRAZO_N_IZQ,
  grupoMonogramaSvg,
} from './generar-iconos.mjs';
const raiz = fileURLToPath(new URL('../', import.meta.url));
/** @param {string} tokens @param {boolean} oscuro */
export function paletaAndroid(tokens, oscuro) {
  const bloque = tokens.match(
    oscuro ? /:root\.ion-palette-dark\s*\{([^}]+)\}/ : /:root\s*\{([^}]+)\}/,
  )?.[1];
  if (!bloque) throw new Error('Falta una paleta de tokens.');
  /** @param {string} nombre */
  const leer = (nombre) => {
    const valor = bloque.match(new RegExp(`--nu-${nombre}:\\s*(#[a-f0-9]{6});`, 'i'))?.[1];
    if (!valor) throw new Error(`Falta el token ${nombre}.`);
    return valor;
  };
  return { bg: leer('bg'), primary: leer('primary'), accent: leer('accent') };
}
const cabecera = '<?xml version="1.0" encoding="utf-8"?>\n';
const espacio = 'xmlns:android="http://schemas.android.com/apk/res/android"';
/** @param {string} color */
const trazosAndroid = (color) =>
  `<path android:strokeColor="${color}" android:strokeAlpha="0.34" android:strokeWidth="1.4" android:strokeLineJoin="round" android:pathData="${TRAZO_HEX}" />` +
  `<path android:fillColor="${color}" android:fillAlpha="0.68" android:pathData="${TRAZO_N_IZQ}" />` +
  `<path android:fillColor="${color}" android:fillAlpha="0.46" android:pathData="${TRAZO_N_DER}" />` +
  `<path android:fillColor="${color}" android:pathData="${TRAZO_N}" />`;
const monograma = `<group android:scaleX="0.72" android:scaleY="0.72" android:translateX="4.48" android:translateY="4.48">${trazosAndroid('@color/nu_primary')}</group>`;
/** @param {string} tokens */
export function recursosMarcaAndroid(tokens) {
  /** @type {Record<string,string>} */ const recursos = {};
  for (const oscuro of [false, true]) {
    const p = paletaAndroid(tokens, oscuro);
    recursos[`${oscuro ? 'values-night' : 'values'}/nu_colores.xml`] =
      cabecera +
      `<resources><color name="nu_bg">${p.bg}</color><color name="nu_primary">${p.primary}</color><color name="nu_accent">${p.accent}</color><bool name="nu_fondo_claro">${!oscuro}</bool></resources>\n`;
  }
  recursos['drawable/nu_monograma.xml'] =
    cabecera +
    `<vector ${espacio} android:width="108dp" android:height="108dp" android:viewportWidth="32" android:viewportHeight="32">${monograma}</vector>\n`;
  recursos['mipmap-anydpi/nu_icono.xml'] =
    cabecera +
    `<vector ${espacio} android:width="108dp" android:height="108dp" android:viewportWidth="32" android:viewportHeight="32"><path android:fillColor="@color/nu_bg" android:pathData="M0,0H32V32H0Z" />${monograma}</vector>\n`;
  recursos['mipmap-anydpi-v26/nu_icono.xml'] =
    cabecera +
    `<adaptive-icon ${espacio}><background android:drawable="@color/nu_bg" /><foreground android:drawable="@drawable/nu_monograma" /></adaptive-icon>\n`;
  recursos['mipmap-anydpi-v33/nu_icono.xml'] =
    cabecera +
    `<adaptive-icon ${espacio}><background android:drawable="@color/nu_bg" /><foreground android:drawable="@drawable/nu_monograma" /><monochrome android:drawable="@drawable/nu_monograma" /></adaptive-icon>\n`;
  recursos['drawable/nu_aviso.xml'] =
    cabecera +
    `<vector ${espacio} android:width="24dp" android:height="24dp" android:viewportWidth="32" android:viewportHeight="32">${trazosAndroid('#FFFFFFFF')}</vector>\n`;
  recursos['drawable/nu_arranque.xml'] =
    cabecera +
    `<layer-list ${espacio}><item android:drawable="@color/nu_bg" /><item android:gravity="center" android:width="96dp" android:height="96dp"><vector android:width="96dp" android:height="96dp" android:viewportWidth="32" android:viewportHeight="32">${trazosAndroid('@color/nu_primary')}</vector></item></layer-list>\n`;
  return recursos;
}
/** Misma geometría que el icono nativo, para revisar los recursos sin afirmar ejecución Android.
 * @param {string} tokens @param {boolean} oscuro
 */
export function svgMarcaAndroid(tokens, oscuro) {
  const p = paletaAndroid(tokens, oscuro);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${p.bg}"/>${grupoMonogramaSvg(p.primary, 'translate(4.48 4.48) scale(.72)')}</svg>`;
}
export async function generarMarcaAndroid() {
  const tokens = await readFile(path.join(raiz, 'apps/app/src/theme/tokens.css'), 'utf8');
  const base = path.join(raiz, 'apps/app/android/app/src/main/res');
  for (const [nombre, contenido] of Object.entries(recursosMarcaAndroid(tokens))) {
    const destino = path.join(base, nombre);
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(destino, contenido);
  }
  console.log('Recursos Android generados desde tokens y monograma N.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await generarMarcaAndroid();
