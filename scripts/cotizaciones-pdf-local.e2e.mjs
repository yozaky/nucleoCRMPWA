import { archivosIonicPdf } from '../apps/app/scripts/configurar-pwa.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarPdfUi } from './pdf-ui-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark']))
    test(`captura PDF sin red ${width} ${tema}`, { timeout: 120000 }, async () => {
      const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio', {
        serviceWorkers: 'allow',
      });
      /** @type {string[]} */ const errores = [];
      p.pagina.on('pageerror', (e) => errores.push(e.message));
      try {
        const id = await sembrarPdfUi(p, 'cotizacion');
        await p.pagina.goto(`${p.base}/ventas/cotizaciones`);
        await p.pagina
          .getByRole('button', { name: 'Actualizar cotizaciones', exact: true })
          .click();
        const documento = p.pagina
          .getByRole('button', { name: /COT-000001/ })
          .filter({ visible: true });
        await expect(documento).toBeVisible({ timeout: 30000 });
        await documento.click();
        await p.pagina.getByRole('button', { name: 'Editar borrador', exact: true }).click();
        const formulario = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
        await expect(
          formulario.getByRole('button', { name: 'Ver PDF de captura', exact: true }),
        ).toBeEnabled({ timeout: 30000 });
        await p.pagina.waitForFunction(async () => {
          const claves = await globalThis.caches.keys(),
            rutas = (
              await Promise.all(
                claves.map(async (c) =>
                  (await (await globalThis.caches.open(c)).keys()).map(
                    (r) => new URL(r.url).pathname,
                  ),
                ),
              )
            ).flat();
          return [
            '/pdf/pdf.worker.min.mjs',
            '/pdf/fonts/Roboto-Regular.ttf',
            '/pdf/fonts/Roboto-Medium.ttf',
          ].every((r) => rutas.includes(r));
        });
        await formulario
          .getByRole('textbox', { name: 'Condiciones', exact: true })
          .fill('Entrega capturada sin conexión.');
        await formulario.getByLabel('Cantidad', { exact: true }).first().fill('1.500');
        await p.contexto.setOffline(true);
        await formulario.getByRole('button', { name: 'Ver PDF de captura', exact: true }).click();
        const lector = p.pagina.locator('nu-lector-pdf');
        await expect(lector.getByText('Texto de la página 1', { exact: true })).toBeVisible();
        await lector.getByText('Texto de la página 1', { exact: true }).click();
        await expect(lector.locator('pre')).toContainText('No tiene folio oficial');
        await expect(lector.locator('pre')).not.toContainText('COT-000001');
        await lector.getByText('Texto de la página 1', { exact: true }).click();
        const analisis = await new AxeBuilder({ page: p.pagina })
          .include('ion-modal')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        assert.deepEqual(
          analisis.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => v.id),
          [],
        );
        await lector.evaluate(async (el) => {
          const c = el.querySelector('ion-content');
          if (c)
            (
              await /** @type {HTMLElement & {getScrollElement:()=>Promise<HTMLElement>}} */ (
                c
              ).getScrollElement()
            ).scrollTop = 0;
          globalThis.window.scrollTo(0, 0);
        });
        if (process.argv.includes('--capturas')) {
          const dir = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T6.2d3');
          await mkdir(dir, { recursive: true });
          await p.pagina.screenshot({
            path: path.join(dir, `local-${width}-${tema}.png`),
            animations: 'disabled',
          });
        }
        await lector.getByRole('button', { name: 'Siguiente', exact: true }).click();
        await lector.getByText('Texto de la página 2', { exact: true }).click();
        await expect(lector.locator('pre')).toContainText('$1,450.00');
        await expect(lector.locator('pre')).toContainText('Entrega capturada sin conexión.');
        await expect(lector.locator('pre')).not.toContainText('RESERVADO');
        const espera = p.pagina.waitForEvent('download');
        await lector.getByRole('button', { name: 'Descargar PDF', exact: true }).click();
        const descarga = await espera;
        assert.equal(descarga.suggestedFilename(), 'cotizacion-borrador-local.pdf');
        await descarga.saveAs(path.join(RAIZ_REPOSITORIO, 'tmp', 'cotizacion-local-sin-red48.pdf'));
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            'SELECT version,condiciones,(SELECT cantidad::text FROM cotizacion_partida WHERE empresa_id=$1 AND cotizacion_id=$2 ORDER BY orden LIMIT 1) cantidad FROM cotizacion WHERE empresa_id=$1 AND id=$2',
            [p.cuenta.id, id],
          ),
        );
        assert.deepEqual(filas.rows, [
          { version: 1, condiciones: 'Entrega acordada.', cantidad: '1.000' },
        ]);
        const cache = await p.pagina.evaluate(async () =>
          (
            await Promise.all(
              (await globalThis.caches.keys()).map(async (c) =>
                (await (await globalThis.caches.open(c)).keys()).map(
                  (r) => new URL(r.url).pathname,
                ),
              ),
            )
          ).flat(),
        );
        assert.ok(cache.every((r) => !r.startsWith('/api/') && !r.endsWith('.pdf')));
        assert.deepEqual(errores, []);
      } catch (e) {
        console.log('Fallo PDF local', {
          errores,
          avisos: await p.pagina
            .locator('nu-cotizacion-formulario [role="alert"],nu-lector-pdf [role="alert"]')
            .allTextContents(),
          visor: await p.pagina.locator('nu-lector-pdf').allTextContents(),
        });
        throw e;
      } finally {
        await p.cerrar();
      }
    });
test('los motores PDF y sus fuentes permanecen fuera del arranque precargado', async () => {
  const www = path.join(RAIZ_REPOSITORIO, 'apps/app/www'),
    m = JSON.parse(await readFile(path.join(www, 'ngsw.json'), 'utf8'));
  const estructura = m.assetGroups.find(
    /** @param {{name:string}} g */ (g) => g.name === 'estructura',
  );
  assert.ok(estructura);
  for (const url of estructura.urls) {
    assert.ok(!url.startsWith('/pdf/'));
    if (url.endsWith('.js')) {
      const js = await readFile(path.join(www, url.slice(1)), 'utf8');
      assert.ok(!js.includes('PDFDocumentLoadingTask'));
      assert.ok(!js.includes('Roboto-Regular.ttf'));
    }
  }
  const grupo = m.assetGroups.find(/** @param {{name:string}} g */ (g) => g.name === 'pdf');
  assert.equal(grupo.installMode, 'lazy');
  assert.ok(grupo.urls.includes('/pdf/pdf.worker.min.mjs'));
  assert.ok(grupo.urls.includes('/pdf/fonts/Roboto-Regular.ttf'));
});
test('PDF prepara solo controles técnicos y conserva otros negocios diferidos', () => {
  const e = {
    outputs: {
      'pdf.js': {
        entryPoint: 'src/app/features/ventas/pdf-vista.component.ts',
        imports: [
          { path: 'modal.js', kind: 'dynamic-import' },
          { path: 'inventario.js', kind: 'dynamic-import' },
        ],
      },
      'modal.js': { entryPoint: 'node_modules/@ionic/core/components/modal.js', imports: [] },
      'inventario.js': {
        entryPoint: 'src/app/features/inventario/inventario.routes.ts',
        imports: [],
      },
    },
  };
  assert.deepEqual(archivosIonicPdf(e), ['/modal.js']);
});
test('PDF rechaza una vista ausente en vez de prometer recursos sin conexión', () => {
  assert.throws(() => archivosIonicPdf({ outputs: {} }), /Falta la vista/);
});
