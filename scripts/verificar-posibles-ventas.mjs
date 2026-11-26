import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const origen = process.env['APP_ORIGIN'] ?? 'http://localhost:8100';
const capturar = process.argv.includes('--capturas');
const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.6a');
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
      const url = `${origen}/dev/navegacion/oportunidades`;
      await pagina.goto(url, { waitUntil: 'networkidle' });
      const contenido = pagina.locator('nu-oportunidades');
      await expect(
        contenido.getByRole('heading', { name: 'Posibles ventas', exact: true }),
      ).toBeVisible();
      await expect(
        contenido.getByText(
          'Personas o negocios que podrían comprarte. Aquí les das seguimiento hasta cerrar la venta.',
          { exact: true },
        ),
      ).toBeVisible();
      await expect(pagina).toHaveURL(url);
      if (await contenido.getByRole('alert').count()) {
        await expect(
          contenido.getByText(
            'No hay posibles ventas guardadas. Crea una para darle seguimiento.',
            { exact: true },
          ),
        ).toHaveCount(0);
      }
      if (width >= 768)
        await expect(
          pagina
            .getByRole('navigation', { name: 'Navegación principal de escritorio' })
            .locator('ion-item')
            .filter({ hasText: 'Posibles ventas' }),
        ).toHaveAttribute('aria-current', 'page');
      if (capturar)
        await pagina.screenshot({ path: path.join(destino, `${tema}-${width}x${height}.png`) });
      await contenido.getByRole('button', { name: 'Nueva posible venta', exact: true }).click();
      const formulario = contenido.getByRole('form', { name: 'Nueva posible venta', exact: true });
      await expect(formulario).toBeVisible();
      const nombre = formulario.getByRole('textbox', {
        name: 'Nombre de la posible venta',
        exact: true,
      });
      await nombre.fill('');
      await nombre.press('Tab');
      await expect(
        formulario.getByText('Escribe el nombre de la posible venta.', { exact: true }),
      ).toBeVisible();
      await nombre.fill('Venta de prueba');
      await expect(
        formulario.getByRole('button', { name: 'Guardar posible venta', exact: true }),
      ).toBeVisible();
      const analisis = await new AxeBuilder({ page: pagina })
        .include('nu-oportunidades')
        .include('.nav-lateral')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        analisis.violations
          .filter((v) => v.impact === 'critical' || v.impact === 'serious')
          .map((v) => ({ id: v.id, elementos: v.nodes.map((n) => n.target) })),
        [],
        `${tema}, ${width}px.`,
      );
      if (capturar)
        await pagina.screenshot({
          path: path.join(destino, `${tema}-${width}x${height}-formulario.png`),
        });
      await contexto.close();
    }
  }
  assert.deepEqual(errores, []);
  console.log(
    'Posibles ventas comprobadas en seis vistas: textos, formulario, URL y accesibilidad.',
  );
} finally {
  await navegador.close();
}
