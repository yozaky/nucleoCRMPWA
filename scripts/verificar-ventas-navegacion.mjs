import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const origen = process.env['APP_ORIGIN'] ?? 'http://localhost:8100';
const capturar = process.argv.includes('--capturas');
const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.5');
if (capturar) await mkdir(destino, { recursive: true });
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
const documentos = [
  { ruta: 'cotizaciones', titulo: 'Cotizaciones' },
  { ruta: 'pedidos', titulo: 'Pedidos' },
  { ruta: 'notas-venta', titulo: 'Notas de venta' },
];
/** @type {string[]} */
const errores = [];
try {
  for (const rol of ['dueno', 'vendedor', 'caja_almacen', 'contador']) {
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
        await contexto.addInitScript(
          (clave) => globalThis.sessionStorage.setItem('nu_diseno_rol', clave),
          rol,
        );
        await contexto.route('**/api/v1/auth/refresh', (ruta) =>
          ruta.fulfill({
            status: 401,
            json: {
              type: 'about:blank',
              title: 'Sesión requerida',
              status: 401,
              code: 'NO_AUTENTICADO',
              detail: 'Inicia sesión para continuar.',
            },
          }),
        );
        const pagina = await contexto.newPage();
        pagina.on('pageerror', (error) => errores.push(error.message));
        const base = `${origen}/dev/navegacion`;
        await pagina.goto(`${base}/ventas`, { waitUntil: 'networkidle' });
        await expect(pagina.getByRole('heading', { name: 'Ventas', exact: true })).toBeVisible();
        const menu = pagina.getByRole('navigation', { name: 'Navegación principal de escritorio' });
        const grupo = menu.getByRole('button', { name: 'Ventas', exact: true });
        const permitidos =
          rol === 'caja_almacen' ? documentos.filter((d) => d.ruta === 'notas-venta') : documentos;
        if (width >= 768) {
          await expect(grupo).toHaveAttribute('aria-expanded', 'true');
          await expect(menu.locator('.subventa:visible')).toHaveCount(permitidos.length + 1);
          await grupo.click();
          await expect(grupo).toHaveAttribute('aria-expanded', 'false');
          await expect(menu.locator('.subventa:visible')).toHaveCount(0);
          await grupo.click();
          await expect(grupo).toHaveAttribute('aria-expanded', 'true');
        }
        let paginaActual = 'nu-ventas';
        for (const documento of permitidos) {
          if (width >= 768) {
            await menu.getByRole('link', { name: documento.titulo, exact: true }).click();
          } else if (pagina.url().endsWith('/ventas')) {
            await pagina.goto(`${base}/ventas/${documento.ruta}`, { waitUntil: 'networkidle' });
          } else {
            await pagina
              .locator(`${paginaActual} ion-segment-button`)
              .filter({ hasText: documento.titulo })
              .click();
          }
          await expect(pagina).toHaveURL(`${base}/ventas/${documento.ruta}`);
          await expect(
            pagina.getByRole('heading', { name: documento.titulo, exact: true }),
          ).toBeVisible();
          await expect(
            pagina.locator('.pagina ion-router-outlet > .ion-page:not(.ion-page-hidden)'),
          ).toHaveCount(1);
          paginaActual = `nu-${documento.ruta}`;
          if (width >= 768) {
            await expect(
              menu.getByRole('link', { name: documento.titulo, exact: true }),
            ).toHaveAttribute('aria-current', 'page');
          } else if (rol !== 'caja_almacen') {
            await expect(
              pagina
                .locator(paginaActual)
                .getByRole('tab', { name: documento.titulo, exact: true }),
            ).toHaveAttribute('aria-selected', 'true');
          }
          if (rol === 'contador') {
            for (const titulo of ['Nueva cotización', 'Nuevo pedido', 'Nueva nota de venta'])
              await expect(pagina.getByText(titulo, { exact: true })).toHaveCount(0);
          }
        }
        if (width < 768 && rol !== 'caja_almacen') {
          const segmento = pagina
            .locator('nu-notas-venta')
            .getByRole('tablist', { name: 'Documentos de venta' });
          await expect(segmento.getByRole('tab')).toHaveCount(3);
          for (const tab of await segmento.getByRole('tab').all()) {
            const caja = await tab.boundingBox();
            assert.ok(caja && caja.width >= 44 && caja.height >= 44);
          }
          const pedido = segmento.getByRole('tab', { name: 'Pedidos', exact: true });
          await pedido.focus();
          await pedido.press('Space');
          await expect(pagina).toHaveURL(`${base}/ventas/pedidos`);
          await expect(pagina.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
          await expect(
            pagina.locator('.pagina ion-router-outlet > .ion-page:not(.ion-page-hidden)'),
          ).toHaveCount(1);
          await expect(
            pagina.locator('nu-pedidos').getByRole('tab', { name: 'Pedidos', exact: true }),
          ).toHaveAttribute('aria-selected', 'true');
          await pagina
            .locator('nu-pedidos ion-segment-button')
            .filter({ hasText: 'Notas de venta' })
            .click();
          await expect(pagina).toHaveURL(`${base}/ventas/notas-venta`);
        }
        if (rol === 'caja_almacen') {
          await expect(menu.getByRole('link', { name: 'Cotizaciones', exact: true })).toHaveCount(
            0,
          );
          await expect(pagina.getByRole('tab')).toHaveCount(0);
        }
        const analisis = await new AxeBuilder({ page: pagina })
          .include('.nav-lateral')
          .include('nu-notas-venta nu-ventas-subnav')
          .include('.cabecera')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        assert.deepEqual(
          analisis.violations
            .filter((v) => v.impact === 'critical' || v.impact === 'serious')
            .map((v) => ({ id: v.id, elementos: v.nodes.map((n) => n.target) })),
          [],
          `${rol}, ${tema}, ${width}px.`,
        );
        if (capturar)
          await pagina.screenshot({
            path: path.join(destino, `${rol}-${tema}-${width}x${height}.png`),
          });
        await pagina.goto(`${base}/clientes`, { waitUntil: 'networkidle' });
        if (width >= 768) await expect(grupo).toHaveAttribute('aria-expanded', 'false');
        await contexto.close();
      }
    }
  }
  assert.deepEqual(errores, []);
  console.log(
    'Navegación de ventas comprobada en 24 vistas: roles, teclado, selección y rutas existentes.',
  );
} finally {
  await navegador.close();
}
