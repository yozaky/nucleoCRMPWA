import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const tarea = process.argv.find((a) => a.startsWith('--tarea='))?.slice('--tarea='.length);
if (tarea && !/^T-UX\.\d+[a-z]?\d*$/.test(tarea))
  throw new Error('Identificador de tarea inválido.');
const capturar = process.argv.includes('--capturas') || Boolean(tarea);
const probarRoles = process.argv.includes('--roles');
const cantidades = new Map([
  ['dueno', 13],
  ['vendedor', 12],
  ['caja_almacen', 9],
  ['contador', 10],
]);
const origen = process.env['APP_ORIGIN'] ?? 'http://localhost:8100';
const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas', tarea ?? 'T2.4');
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
  for (const rol of probarRoles ? [...cantidades.keys()] : ['dueno']) {
    const cantidad = cantidades.get(rol);
    assert.ok(cantidad);
    const prefijo = probarRoles ? `${rol}-` : '';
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
        for (const selector of ['.cabecera', '.lateral', '.inferior']) {
          const elemento = pagina.locator(selector);
          if (!(await elemento.isVisible())) continue;
          const estilo = await elemento.evaluate((e) => {
            const css = globalThis.getComputedStyle(e);
            return {
              sombra: css.boxShadow,
              filtro: css.backdropFilter,
              fondo: css.backgroundColor,
            };
          });
          assert.equal(estilo.sombra, 'none');
          assert.equal(estilo.filtro, 'none');
          assert.match(estilo.fondo, /^rgb\(/, 'La navegación requiere superficies opacas.');
        }
        if (width >= 768) {
          await expect(escritorio).toBeVisible();
          await expect(movil).toBeHidden();
          await expect(escritorio.getByRole('link')).toHaveCount(cantidad - 1);
          await expect(
            escritorio.getByRole('button', { name: 'Ventas', exact: true }),
          ).toHaveAttribute('aria-expanded', 'false');
          await expect(
            escritorio.getByRole('link', { name: 'Importar datos', exact: true }),
          ).toHaveCount(rol === 'dueno' ? 1 : 0);
          await expect(
            escritorio.getByRole('link', { name: 'Posibles ventas', exact: true }),
          ).toHaveCount(rol === 'dueno' || rol === 'vendedor' ? 1 : 0);
          await expect(
            escritorio.getByRole('link', { name: 'Notificaciones', exact: true }),
          ).toBeVisible();
          const lateral = await pagina.locator('.lateral').boundingBox();
          const contenido = await pagina.locator('#contenido-nucleo').boundingBox();
          assert.ok(lateral && contenido);
          assert.equal(Math.round(lateral.width), width >= 1200 ? 268 : 72);
          assert.ok(
            contenido.x >= lateral.x + lateral.width - 1,
            'El lateral no debe tapar contenido.',
          );
          await expect(pagina.getByRole('button', { name: 'Menú', exact: true })).toHaveCount(0);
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
        if (width >= 768)
          await escritorio
            .getByRole('link', { name: 'Ajustes', exact: true })
            .scrollIntoViewIfNeeded();
        if (width < 768)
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
            path: path.join(destino, `${prefijo}${tema}-${width}x${height}.png`),
            fullPage: true,
          });
        const analisis = await new AxeBuilder({ page: pagina })
          .include('nav[aria-label="Navegación principal de escritorio"]')
          .include('nav[aria-label="Navegación principal móvil"]')
          .include('.cabecera')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        assert.deepEqual(
          analisis.violations
            .filter((v) => v.impact === 'critical' || v.impact === 'serious')
            .map((v) => ({ id: v.id, elementos: v.nodes.map((n) => n.target) })),
          [],
          `Accesibilidad de navegación: ${tema}, ${width}px.`,
        );
        // Se descarga la página antes de desconectar; esta tarea aún no incorpora el service worker.
        const principal = width >= 768 ? escritorio : movil;
        await principal.getByRole('link', { name: 'Clientes', exact: true }).click();
        await expect(pagina.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
        await contexto.setOffline(true);
        const avisoSinRed = pagina.getByRole('status').filter({
          hasText: 'Sin conexión. Tus cambios se enviarán cuando haya internet.',
        });
        await expect(avisoSinRed).toBeVisible();
        await expect(avisoSinRed).not.toContainText('Pendientes:');
        if (capturar && (!probarRoles || rol === 'dueno'))
          await pagina.screenshot({
            path: path.join(destino, `${prefijo}sin-conexion-${tema}-${width}x${height}.png`),
            fullPage: true,
          });
        await contexto.setOffline(false);
        await expect(avisoSinRed).toHaveCount(0);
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
        const menuBasico = width >= 768 ? escritorio : movil;
        await expect(menuBasico.getByRole('link')).toHaveCount(width >= 768 ? 6 : 5);
        await expect(menuBasico.getByRole('link', { name: 'Ventas', exact: true })).toHaveCount(0);
        await pagina.goto(`${origen}/dev/navegacion-basica/inventario`, {
          waitUntil: 'networkidle',
        });
        await expect(
          pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
        ).toBeVisible();
        await expect(pagina.getByRole('main')).toContainText('Tu plan no tiene esta función.');
        await expect(pagina.getByRole('main')).toHaveCount(1);
        if (capturar && (!probarRoles || rol === 'dueno'))
          await pagina.screenshot({
            path: path.join(destino, `${prefijo}sin-acceso-${tema}-${width}x${height}.png`),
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
  }
  assert.deepEqual(errores, [], 'La navegación no debe producir errores JavaScript.');
  console.log(
    probarRoles
      ? 'Cuatro roles comprobados en veinticuatro vistas: navegación, teclado, acceso y desconexión.'
      : 'Navegación, enlaces, selección, teclado y conexión comprobados en seis vistas.',
  );
} finally {
  await navegador.close();
}
