import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const fuente = fileURLToPath(new URL('../apps/app/src/', import.meta.url));
const archivoTokens = path.join(fuente, 'theme', 'tokens.css');
const css = await readFile(archivoTokens, 'utf8');

/** @param {string} selector */
function tokens(selector) {
  const bloque = css.split(`${selector} {`)[1]?.split('}')[0];
  assert.ok(bloque, `Falta la paleta ${selector}.`);
  return new Map(
    [...bloque.matchAll(/(--nu-[\w-]+):\s*([^;]+);/g)].map((m) => {
      assert.ok(m[1] && m[2]);
      return [m[1], m[2].trim()];
    }),
  );
}

/** @param {Map<string, string>} paleta @param {string} nombre */
function color(paleta, nombre) {
  const valor = paleta.get(`--nu-${nombre}`);
  assert.ok(valor && /^#[a-f\d]{6}$/i.test(valor), `Color inválido: ${nombre}.`);
  return [1, 3, 5].map((i) => Number.parseInt(valor.slice(i, i + 2), 16));
}

/** @param {number[]} rgb */
function luminancia(rgb) {
  const canales = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = canales;
  assert.ok(r !== undefined && g !== undefined && b !== undefined);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @param {number[]} a @param {number[]} b */
function contraste(a, b) {
  const l1 = luminancia(a);
  const l2 = luminancia(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('el cálculo usa luminancia sRGB sin redondear el umbral', () => {
  assert.equal(contraste([0, 0, 0], [255, 255, 255]), 21);
  assert.equal(contraste([255, 255, 255], [255, 255, 255]), 1);
  assert.ok(contraste([118, 118, 118], [255, 255, 255]) >= 4.5);
  assert.ok(contraste([119, 119, 119], [255, 255, 255]) < 4.5);
});

const claro = tokens(':root');
const oscuro = new Map([...claro, ...tokens(':root.ion-palette-dark')]);
const fondos = ['bg', 'surface', 'surface-2', 'primary-soft'];
/** @type {[string, Map<string, string>][]} */
const paletas = [
  ['claro', claro],
  ['oscuro', oscuro],
];
for (const [tema, paleta] of paletas) {
  test(`paleta ${tema}: fondos semánticos con texto legible`, () => {
    for (const estado of ['accent', 'success', 'warning', 'danger']) {
      for (const texto of [estado, 'text', 'text-muted']) {
        const razon = contraste(color(paleta, texto), color(paleta, `${estado}-soft`));
        assert.ok(razon >= 4.5, `${texto}/${estado}-soft: ${razon.toFixed(3)}:1.`);
      }
    }
    for (const fondo of ['success-soft', 'warning-soft']) {
      const razon = contraste(color(paleta, 'danger'), color(paleta, fondo));
      assert.ok(razon >= 4.5, `danger/${fondo}: ${razon.toFixed(3)}:1.`);
    }
  });
  test(`paleta ${tema}: texto 4.5:1 y bordes/foco 3:1 sobre cada fondo`, () => {
    for (const fondo of fondos) {
      for (const texto of [
        'text',
        'text-muted',
        'primary',
        'accent',
        'success',
        'warning',
        'danger',
      ]) {
        const razon = contraste(color(paleta, texto), color(paleta, fondo));
        assert.ok(razon >= 4.5, `${texto}/${fondo}: ${razon.toFixed(3)}:1, requiere 4.5:1.`);
      }
      for (const control of ['border', 'primary']) {
        const razon = contraste(color(paleta, control), color(paleta, fondo));
        assert.ok(razon >= 3, `${control}/${fondo}: ${razon.toFixed(3)}:1, requiere 3:1.`);
      }
    }
  });

  test(`paleta ${tema}: texto de botones y variantes de Ionic con 4.5:1`, () => {
    for (const base of ['primary', 'accent', 'success', 'warning', 'danger']) {
      const texto = color(paleta, base === 'primary' ? 'on-primary' : 'on-status');
      for (const variante of ['', '-shade', '-tint']) {
        const razon = contraste(texto, color(paleta, `${base}${variante}`));
        assert.ok(razon >= 4.5, `${base}${variante}: ${razon.toFixed(3)}:1, requiere 4.5:1.`);
      }
    }
    for (const base of [
      'bg',
      'text',
      'primary',
      'accent',
      'success',
      'warning',
      'danger',
      'on-primary',
      'on-status',
    ]) {
      const rgb = paleta.get(`--nu-${base}-rgb`)?.split(',').map(Number);
      assert.deepEqual(rgb, color(paleta, base), `Los canales RGB de ${base} deben coincidir.`);
    }
  });
}

test('los colores hexadecimales de la app se declaran únicamente en tokens.css', async () => {
  // Excepción aprobada en DECISIONES: el marco del acceso usa el diseño v2 de
  // NuevoLogin (degradados y colores propios) y se revisa por separado.
  // Excepción aprobada: la carpeta completa del acceso usa el diseño v2 de
  // NuevoLogin (degradados y colores propios) y se revisa por separado.
  const carpetaAcceso = path.join(fuente, 'app', 'features', 'acceso', path.sep);
  const enExcepcion = (/** @type {string} */ archivo) => archivo.startsWith(carpetaAcceso);
  const entradas = await readdir(fuente, { recursive: true, withFileTypes: true });
  for (const entrada of entradas) {
    if (!entrada.isFile() || !/\.(css|ts|html|svg)$/.test(entrada.name)) continue;
    const archivo = path.join(entrada.parentPath, entrada.name);
    if (archivo === archivoTokens || enExcepcion(archivo)) continue;
    const contenido = await readFile(archivo, 'utf8');
    assert.doesNotMatch(
      contenido,
      /#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{4}|[a-f\d]{3})\b/i,
      `Color fuera de tokens.css: ${path.relative(fuente, archivo)}.`,
    );
  }
});
