import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
const rutas = [
  ['/acceso', 'Acceso'],
  ['/clientes', 'Clientes'],
  ['/ventas', 'Ventas'],
  ['/inventario', 'Inventario'],
  ['/inicio', 'Inicio'],
  ['/ajustes', 'Ajustes'],
  ['/', 'Acceso'],
  ['/ruta-inexistente', 'Acceso'],
];
/** @type {string[]} */
const errores = [];
const iphone = devices['iPhone 13'];
assert.ok(iphone);
try {
  for (const colorScheme of ['light', 'dark']) {
    const pagina = await navegador.newPage({
      viewport: { width: 375, height: 812 },
      colorScheme: colorScheme === 'dark' ? 'dark' : 'light',
      reducedMotion: 'reduce',
      userAgent: iphone.userAgent,
    });
    pagina.on('pageerror', (error) => errores.push(error.message));
    for (const [ruta, titulo] of rutas) {
      assert.ok(ruta && titulo);
      await pagina.goto(`http://localhost:8100${ruta}`, { waitUntil: 'networkidle' });
      await pagina.evaluate((oscuro) => {
        globalThis.document.documentElement.classList.toggle('ion-palette-dark', oscuro);
        globalThis.document.documentElement.style.colorScheme = oscuro ? 'dark' : 'light';
      }, colorScheme === 'dark');
      await pagina.getByRole('heading', { level: 1, name: titulo, exact: true }).waitFor();
      assert.equal(await pagina.title(), `${titulo} | Núcleo`);
      assert.equal(await pagina.locator('html').getAttribute('lang'), 'es-MX');
      assert.ok(
        await pagina.locator('ion-app').evaluate((elemento) => elemento.classList.contains('md')),
      );
    }
    await pagina.close();
  }
  assert.deepEqual(errores, [], 'Las rutas no deben producir errores JavaScript.');
  console.log(
    'Ocho rutas comprobadas en ambos esquemas de color; títulos, idioma y modo md correctos.',
  );
} finally {
  await navegador.close();
}
