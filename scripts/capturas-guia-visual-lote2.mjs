import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

/**
 * Capturas de la guia visual (lote 2): panel con tarjetas y grafica SVG,
 * tareas con chips de prioridad, clientes con chips de etapa, existencias con barra,
 * importaciones con stepper y acceso con toggle de password.
 * Uso: node scripts/capturas-guia-visual-lote2.mjs [origen]
 * Requiere la app en desarrollo (ng serve) porque recorre /dev/*.
 */
const origen = process.argv[2] ?? 'http://localhost:8100';
const destino = path.join(RAIZ_REPOSITORIO, 'docs', 'capturas', 'guia-visual-lote2');
await mkdir(destino, { recursive: true });
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
const rutas = [
  ['panel', '/dev/navegacion/panel'],
  ['tareas', '/dev/navegacion/tareas'],
  ['clientes', '/dev/navegacion/clientes'],
  ['inventario', '/dev/navegacion/inventario'],
  ['importar', '/dev/navegacion/importar'],
  ['login', '/acceso/login'],
];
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
      const contexto = await navegador.newContext({
        viewport: { width, height },
        colorScheme: tema === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      for (const [nombre, ruta] of rutas) {
        const pagina = await contexto.newPage();
        pagina.on('pageerror', (error) => errores.push(`${nombre}: ${error.message}`));
        await pagina.goto(`${origen}${ruta}`, { waitUntil: 'networkidle' });
        await pagina.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 });
        await pagina.evaluate(async () => {
          await globalThis.document.fonts.ready;
        });
        const ancho = await pagina.evaluate(() => ({
          contenido: globalThis.document.documentElement.scrollWidth,
          ventana: globalThis.document.documentElement.clientWidth,
        }));
        assert.ok(
          ancho.contenido <= ancho.ventana,
          `La pagina ${nombre} se desborda a ${width}px en ${tema}.`,
        );
        await pagina.screenshot({
          path: path.join(destino, `${nombre}-${tema}-${width}x${height}.png`),
          fullPage: true,
        });
        await pagina.close();
      }
      await contexto.close();
    }
  }
  assert.deepEqual(errores, [], 'La app no debe generar errores de JavaScript.');
  console.log(`Capturas generadas en docs/capturas/guia-visual-lote2 (${rutas.length} rutas).`);
} finally {
  await navegador.close();
}
