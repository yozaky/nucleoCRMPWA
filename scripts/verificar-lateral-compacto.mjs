import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const origen = process.env['APP_ORIGIN'] ?? 'http://localhost:8100';
const capturar = process.argv.includes('--capturas');
const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.4c');
if (capturar) await mkdir(destino, { recursive: true });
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
      [1199, 800],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        viewport: { width, height },
        colorScheme: tema === 'claro' ? 'light' : 'dark',
        reducedMotion: 'reduce',
      });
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
      await pagina.goto(`${origen}/dev/navegacion/mas`, { waitUntil: 'networkidle' });
      await expect(pagina.getByRole('heading', { name: 'Más', exact: true })).toBeVisible();
      const lateral = pagina.locator('.lateral');
      const ayuda = pagina.locator('.ayuda-lateral');
      if (width >= 768 && width < 1200) {
        const rectangulo = await lateral.boundingBox();
        assert.equal(rectangulo?.width, 72);
        for (const etiqueta of await lateral.locator('.etiqueta-lateral').all()) {
          const ancho = await etiqueta.evaluate((el) => el.getBoundingClientRect().width);
          assert.ok(ancho <= 1, 'El lateral compacto no debe mostrar rótulos.');
        }
        const enlace = lateral.getByRole('link', { name: 'Posibles ventas', exact: true });
        await expect(enlace).toHaveAccessibleName('Posibles ventas');
        await enlace.hover();
        await expect(ayuda).toHaveText('Posibles ventas');
        await expect(ayuda).toBeVisible();
        if (capturar)
          await pagina.screenshot({
            path: path.join(destino, `${tema}-${width}x${height}-nombre.png`),
          });
        await ayuda.hover();
        await expect(ayuda).toBeVisible();
        await pagina.mouse.move(width - 16, 16);
        await expect(ayuda).toHaveCount(0);
        await enlace.focus();
        await expect(ayuda).toHaveText('Posibles ventas');
        await pagina.keyboard.press('Escape');
        await expect(ayuda).toHaveCount(0);
        await expect(enlace).toBeFocused();
        await pagina.keyboard.press('Tab');
        await expect(ayuda).toBeVisible();
        await pagina.keyboard.press('Escape');
        const ventas = lateral.getByRole('button', { name: 'Ventas', exact: true });
        await ventas.click();
        await expect(ventas).toHaveAttribute('aria-expanded', 'true');
        for (const nombre of ['Ver ventas', 'Cotizaciones', 'Pedidos', 'Notas de venta']) {
          const seccion = lateral.getByRole('link', { name: nombre, exact: true });
          await expect(seccion.locator('ion-icon')).toBeVisible();
          await seccion.focus();
          await expect(ayuda).toHaveText(nombre);
          const caja = await seccion.boundingBox();
          assert.ok(caja && caja.width >= 44 && caja.height >= 44);
          assert.equal(
            await seccion
              .locator('.etiqueta-lateral')
              .evaluate((el) => el.getBoundingClientRect().width),
            1,
          );
        }
        if (capturar && width === 768)
          await pagina.screenshot({
            path: path.join(destino, `${tema}-${width}x${height}-ventas.png`),
          });
        await pagina.keyboard.press('Escape');
        await ventas.click();
        await expect(ventas).toHaveAttribute('aria-expanded', 'false');
        await lateral.getByRole('button', { name: 'Claro', exact: true }).focus();
        await expect(ayuda).toHaveText('Claro');
        await pagina.setViewportSize({ width: 1200, height });
        await expect(ayuda).toHaveCount(0);
        await pagina.setViewportSize({ width, height });
        await pagina.keyboard.press('Escape');
        await pagina.mouse.move(width - 16, 16);
      } else if (width >= 1200) {
        await expect(
          lateral.locator('ion-label').filter({ hasText: 'Posibles ventas' }),
        ).toBeVisible();
        await lateral.getByRole('link', { name: 'Posibles ventas', exact: true }).hover();
        await expect(ayuda).toHaveCount(0);
      } else {
        await expect(lateral).not.toBeVisible();
        await expect(pagina.locator('.inferior')).toBeVisible();
      }
      const analisis = await new AxeBuilder({ page: pagina })
        .include('.lateral')
        .include('.cabecera')
        .include('.inferior')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        analisis.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({ id: v.id, nodos: v.nodes.map((n) => n.target) })),
        [],
      );
      if (capturar)
        await pagina.screenshot({ path: path.join(destino, `${tema}-${width}x${height}.png`) });
      await contexto.close();
    }
  }
  assert.deepEqual(errores, []);
  console.log('Lateral compacto comprobado: iconos, nombres, teclado y ocho vistas accesibles.');
} finally {
  await navegador.close();
}
