import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const capturar = process.argv.includes('--capturas');
const origen = process.env['APP_ORIGIN'] ?? 'http://localhost:8100';
const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T2.4');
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
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        viewport: { width, height },
        colorScheme: tema === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      // La navegación de diseño no depende de que el API local esté encendido.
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
      await expect(pagina.getByRole('main')).toHaveCount(1);
      await pagina.keyboard.press('Tab');
      await expect(pagina.getByRole('link', { name: 'Ir al contenido' })).toBeFocused();
      await pagina.keyboard.press('Enter');
      await expect(pagina.locator('#contenido-nucleo')).toBeFocused();
      await expect(pagina.getByText('Vista de diseño. Datos de ejemplo.')).toBeVisible();
      const escritorio = pagina.getByRole('navigation', {
        name: 'Navegación principal de escritorio',
      });
      const movil = pagina.getByRole('navigation', { name: 'Navegación principal móvil' });
      if (width >= 992) {
        await expect(escritorio).toBeVisible();
        await expect(movil).toBeHidden();
        await expect(escritorio.getByRole('link')).toHaveCount(12);
        await expect(
          escritorio.getByRole('link', { name: 'Notificaciones', exact: true }),
        ).toBeVisible();
      } else {
        await expect(escritorio).toBeHidden();
        await expect(movil).toBeVisible();
        await expect(movil.getByRole('link')).toHaveCount(5);
        await expect(movil.getByRole('link', { name: 'Más', exact: true })).toHaveAttribute(
          'aria-current',
          'page',
        );
        for (const enlace of await movil.getByRole('link').all()) {
          const caja = await enlace.boundingBox();
          assert.ok(caja && caja.height >= 44 && caja.width >= 44);
        }
      }
      await pagina.getByRole('main').getByRole('link', { name: 'Ajustes', exact: true }).click();
      await expect(pagina.getByRole('heading', { name: 'Ajustes', exact: true })).toBeVisible();
      if (width < 992)
        await expect(movil.getByRole('link', { name: 'Más', exact: true })).toHaveAttribute(
          'aria-current',
          'page',
        );
      else await expect(escritorio.locator('ion-item.seleccionado')).toHaveText('Ajustes');
      await pagina.evaluate(async () => {
        await globalThis.document.fonts.ready;
      });
      if (capturar)
        await pagina.screenshot({
          path: path.join(destino, `${tema}-${width}x${height}.png`),
          fullPage: true,
        });
      // Se descarga la página antes de desconectar; esta tarea aún no incorpora el service worker.
      const principal = width >= 992 ? escritorio : movil;
      await principal.getByRole('link', { name: 'Clientes', exact: true }).click();
      await expect(pagina.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      await contexto.setOffline(true);
      await expect(pagina.getByRole('status')).toContainText(
        'Sin conexión. Tus cambios se enviarán cuando haya internet.',
      );
      await expect(pagina.getByRole('status')).not.toContainText('Pendientes:');
      if (capturar)
        await pagina.screenshot({
          path: path.join(destino, `sin-conexion-${tema}-${width}x${height}.png`),
          fullPage: true,
        });
      await contexto.setOffline(false);
      await expect(pagina.getByRole('status')).toHaveText('');
      const desborda = await pagina.evaluate(
        () =>
          globalThis.document.documentElement.scrollWidth >
          globalThis.document.documentElement.clientWidth,
      );
      assert.equal(desborda, false, 'El layout no debe desbordarse horizontalmente.');
      await pagina.goto(`${origen}/dev/navegacion-basica/clientes`, {
        waitUntil: 'networkidle',
      });
      await expect(pagina.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      const menuBasico = width >= 992 ? escritorio : movil;
      await expect(menuBasico.getByRole('link')).toHaveCount(width >= 992 ? 6 : 3);
      await expect(menuBasico.getByRole('link', { name: 'Ventas', exact: true })).toHaveCount(0);
      await pagina.goto(`${origen}/dev/navegacion-basica/inventario`, {
        waitUntil: 'networkidle',
      });
      await expect(
        pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
      ).toBeVisible();
      await expect(pagina.getByRole('main')).toContainText('Tu plan no tiene esta función.');
      await expect(pagina.getByRole('main')).toHaveCount(1);
      if (capturar)
        await pagina.screenshot({
          path: path.join(destino, `sin-acceso-${tema}-${width}x${height}.png`),
          fullPage: true,
        });
      await pagina.getByRole('link', { name: 'Volver al inicio' }).click();
      await expect(pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await menuBasico.getByRole('link', { name: 'Clientes', exact: true }).focus();
      await pagina.keyboard.press('Enter');
      await expect(pagina.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
      await contexto.close();
    }
  }
  assert.deepEqual(errores, [], 'La navegación no debe producir errores JavaScript.');
  console.log('Navegación, enlaces, selección, teclado y conexión comprobados en seis vistas.');
} finally {
  await navegador.close();
}
