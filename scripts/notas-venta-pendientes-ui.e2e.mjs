import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const ejecutar = promisify(execFile);
const app = path.join(RAIZ_REPOSITORIO, 'apps/app');
const temporales = path.join(RAIZ_REPOSITORIO, 'tmp/pwa');
await mkdir(temporales, { recursive: true });
const temporal = await mkdtemp(path.join(temporales, 'notas-pendientes-'));
const capturas = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T6.6s5a');
const detalles = path.join(RAIZ_REPOSITORIO, 'tmp/capturas/T6.6s5a');
await mkdir(capturas, { recursive: true });
await mkdir(detalles, { recursive: true });
/** @type {import('@playwright/test').Browser | undefined} */ let navegador;
/** @type {Awaited<ReturnType<typeof crearApiAjustesPrueba>> | undefined} */ let api;
/** @type {Awaited<ReturnType<typeof servirAppPrueba>> | undefined} */ let servidor;
try {
  await ejecutar(
    process.execPath,
    [
      path.join(app, 'node_modules/@angular/cli/bin/ng.js'),
      'build',
      '--configuration',
      'development',
      '--aot',
      '--delete-output-path=false',
      '--output-path',
      temporal,
    ],
    { cwd: app, maxBuffer: 4 * 1024 * 1024 },
  );
  const build = existsSync(path.join(temporal, 'index.html'))
    ? temporal
    : path.join(temporal, 'browser');
  api = await crearApiAjustesPrueba();
  api.estado.activa = false;
  servidor = await servirAppPrueba(api.origen, { directorio: () => build });
  const edge = path.join(
    process.env['PROGRAMFILES(X86)'] ?? '',
    'Microsoft/Edge/Application/msedge.exe',
  );
  navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  for (const tema of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        colorScheme: tema,
        viewport: { width, height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      const pagina = await contexto.newPage();
      /** @type {string[]} */ const errores = [];
      pagina.on('pageerror', (e) => errores.push(e.message));
      await pagina.goto(servidor.origen + '/dev/notas-venta');
      await expect(
        pagina.getByRole('heading', { name: 'Diseño de notas de venta', exact: true }),
      ).toBeVisible();
      await pagina.evaluate(async () => {
        await globalThis.document.fonts.ready;
      });
      await expect(pagina.locator('nu-notas-venta-lista').getByRole('status')).toHaveText(
        '1 nota de venta en esta página',
      );
      assert.equal(
        await pagina.evaluate(() =>
          globalThis.document.documentElement.classList.contains('ion-palette-dark'),
        ),
        tema === 'dark',
      );
      await expect(
        pagina
          .locator('nu-notas-venta-lista')
          .getByText('Pendiente por revisar', { exact: true })
          .filter({ visible: true }),
      ).toHaveCount(1);
      await expect(
        pagina.locator('nu-nota-venta-detalle').getByText('Pendiente de enviar', { exact: true }),
      ).toBeVisible();
      await expect(
        pagina.getByText('El folio oficial se asignará al sincronizar.', { exact: true }),
      ).toBeVisible();
      await pagina.evaluate(async () => {
        await new Promise((resolve) =>
          globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(resolve)),
        );
        await Promise.all(
          globalThis.document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => {})),
        );
      });
      const nombre = `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}.png`;
      await pagina.screenshot({ path: path.join(capturas, nombre), animations: 'disabled' });
      for (const selector of ['nu-notas-venta-lista', 'nu-nota-venta-detalle']) {
        await pagina.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'start' }));
        const r = await new AxeBuilder({ page: pagina })
          .include(selector)
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        assert.deepEqual(
          r.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => ({ id: v.id, nodos: v.nodes.map((n) => n.failureSummary) })),
          [],
        );
      }
      await pagina.screenshot({ path: path.join(detalles, nombre), animations: 'disabled' });
      assert.equal(
        await pagina.evaluate(
          () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
        ),
        false,
      );
      assert.deepEqual(errores, []);
      await contexto.close();
      console.log(`${nombre}: lista y detalle sin incidencias graves de accesibilidad.`);
    }
} finally {
  await navegador?.close();
  await servidor?.cerrar();
  await api?.cerrar();
  assert.equal(path.dirname(temporal), temporales);
  assert.ok(path.basename(temporal).startsWith('notas-pendientes-'));
  await rm(temporal, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
