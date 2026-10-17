import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const tarea = process.argv[2];
const ruta = process.argv[3] ?? '/';
if (!tarea || !/^T\d+\.\d+[a-z]?\d*$/.test(tarea) || !ruta.startsWith('/') || ruta.startsWith('//'))
  throw new Error('Usa capturar-app.mjs T2.1a /ruta-local.');

const destino = path.join(RAIZ_REPOSITORIO, 'docs', 'capturas', tarea);
await mkdir(destino, { recursive: true });
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
/** @type {string[]} */
const errores = [];
try {
  for (const tema of ['claro', 'oscuro']) {
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const pagina = await navegador.newPage({
        viewport: { width, height },
        colorScheme: tema === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto(`http://localhost:8100${ruta}`, { waitUntil: 'networkidle' });
      assert.equal(await pagina.locator('html').getAttribute('lang'), 'es-MX');
      await pagina.getByRole('heading', { level: 1 }).first().waitFor();
      await pagina.evaluate(async (oscuro) => {
        globalThis.document.documentElement.classList.toggle('ion-palette-dark', oscuro);
        globalThis.document.documentElement.style.colorScheme = oscuro ? 'dark' : 'light';
        await globalThis.document.fonts.ready;
      }, tema === 'oscuro');
      const fuente = await pagina.evaluate(() => ({
        familia: globalThis.getComputedStyle(globalThis.document.body).fontFamily,
        lista: globalThis.document.fonts.check('600 30px "Public Sans Variable"'),
      }));
      assert.ok(
        fuente.familia.includes('Public Sans Variable') && fuente.lista,
        'La fuente local debe estar disponible.',
      );
      const ancho = await pagina.evaluate(() => ({
        contenido: globalThis.document.documentElement.scrollWidth,
        ventana: globalThis.document.documentElement.clientWidth,
      }));
      assert.ok(ancho.contenido <= ancho.ventana, 'La página no debe desbordarse horizontalmente.');
      await pagina.screenshot({
        path: path.join(destino, `${tema}-${width}x${height}.png`),
        fullPage: true,
      });
      await pagina.close();
    }
  }
  assert.deepEqual(errores, [], 'La app no debe generar errores de JavaScript.');
  console.log(
    `Seis capturas generadas en docs/capturas/${tarea}; idioma y desbordamiento comprobados.`,
  );
} finally {
  await navegador.close();
}
