import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const origen = 'http://localhost:8100';
const destino = fileURLToPath(new URL('../docs/capturas/T2.6a/', import.meta.url));
const capturar = process.argv.includes('--capturas');
if (capturar) await mkdir(destino, { recursive: true });
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const browser = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
try {
  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      if (!width || !height) throw new Error('Falta el tamaño.');
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme,
        reducedMotion: 'reduce',
      });
      let envios = 0;
      await context.route('**/api/v1/**', async (route) => {
        const login = route.request().url().endsWith('/auth/login');
        if (login) {
          envios++;
          assert.deepEqual(route.request().postDataJSON(), {
            correo: 'persona@ejemplo.invalid',
            password: 'Frase sintética segura 42',
          });
        }
        await route.fulfill({
          status: 401,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            title: 'No autenticado',
            status: 401,
            code: 'NO_AUTENTICADO',
            detail: login ? 'Revisa el correo y la contraseña.' : 'Inicia sesión para continuar.',
          }),
        });
      });
      const page = await context.newPage();
      await page.goto(`${origen}/acceso`);
      await expect(
        page.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('main')).toHaveCount(1);
      assert.equal(
        await page.evaluate(
          () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
        ),
        false,
      );
      if (capturar)
        await page.screenshot({
          path: path.join(destino, `login-${width}-${colorScheme}.png`),
          fullPage: true,
        });
      await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      assert.equal(envios, 0);
      await expect(
        page.getByText('Escribe un correo válido, por ejemplo nombre@negocio.mx.'),
      ).toBeVisible();
      await page
        .getByRole('textbox', { name: 'Correo electrónico', exact: true })
        .fill('PERSONA@ejemplo.invalid');
      await page.getByLabel('Contraseña', { exact: true }).fill('Frase sintética segura 42');
      await page.getByLabel('Contraseña', { exact: true }).press('Enter');
      await expect(page.locator('.mensaje.error[role="alert"]')).toHaveText(
        'Revisa el correo y la contraseña.',
      );
      assert.equal(envios, 1);
      await expect(page.getByRole('button', { name: 'Iniciar sesión', exact: true })).toBeEnabled();
      await context.close();
    }
  }
  console.log(
    'Acceso verificado en seis vistas: validación, teclado y error recuperable. HTTP simulado.',
  );
} finally {
  await browser.close();
}
