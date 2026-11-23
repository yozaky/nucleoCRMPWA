import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

const capturas = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.3');
await mkdir(capturas, { recursive: true });
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
try {
  for (const tema of ['light', 'dark'])
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        viewport: { width, height },
        colorScheme: tema === 'dark' ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      await contexto.route('**/api/v1/auth/refresh', (ruta) =>
        ruta.fulfill({
          status: 401,
          json: { status: 401, code: 'NO_AUTENTICADO', detail: 'Inicia sesión para continuar.' },
        }),
      );
      const pagina = await contexto.newPage();
      /** @type {string[]} */ const errores = [];
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto('http://localhost:8100/dev/estilos', { waitUntil: 'networkidle' });
      await expect(
        pagina.getByRole('heading', { name: 'Campos con ayuda en línea', exact: true }),
      ).toBeVisible();
      for (const [indice, nombre] of [
        'Referencia del cliente',
        'Condición de venta',
        'Observaciones de ejemplo',
      ].entries()) {
        const campo = pagina.locator('nu-campo').nth(indice);
        const entrada = campo
          .locator('[nuControl]')
          .locator('input, textarea, button')
          .filter({ visible: true })
          .first();
        const boton = campo.getByRole('button', { name: 'Ayuda sobre ' + nombre, exact: true });
        await expect(entrada).toHaveAccessibleDescription(
          new RegExp(indice === 0 ? 'Obligatorio' : 'Opcional'),
        );
        const rectangulo = await boton.boundingBox();
        assert.ok(rectangulo && rectangulo.width >= 44 && rectangulo.height >= 44);
        await boton.focus();
        await pagina.keyboard.press('Space');
        await expect(boton).toHaveAttribute('aria-expanded', 'true');
        const texto = await campo.locator('.ayuda-campo').innerText();
        const primeraLinea = texto.split('\n')[0];
        assert.ok(primeraLinea);
        const descripcion = new RegExp(primeraLinea);
        await expect(entrada).toHaveAccessibleDescription(descripcion);
        if (indice === 0) {
          await entrada.fill('');
          await entrada.blur();
          await expect(entrada).toHaveAccessibleDescription(
            /Escribe una referencia para continuar/,
          );
          await expect(entrada).toHaveAccessibleDescription(/distinguir clientes/);
          await expect(entrada).toHaveAccessibleDescription(/Obligatorio/);
        }
        if (indice === 1) {
          await entrada.focus();
          await pagina.keyboard.press('Enter');
          await pagina.getByRole('radio', { name: 'Crédito', exact: true }).click();
          await expect(pagina.locator('ion-popover')).toHaveCount(0);
          await expect(entrada).toHaveAccessibleName('Condición de venta, Crédito');
          await expect(entrada).toHaveAccessibleDescription(/Opcional/);
          await expect(entrada).toHaveAccessibleDescription(/Crédito significa/);
        }
        await campo.scrollIntoViewIfNeeded();
        await pagina.screenshot({
          path: path.join(capturas, `${width}-${tema}-campo-${indice}.png`),
          animations: 'disabled',
        });
        await entrada.focus();
        await pagina.keyboard.press('Escape');
        await expect(boton).toBeFocused();
        await expect(boton).toHaveAttribute('aria-expanded', 'false');
        await expect(campo.locator('.ayuda-campo')).toBeHidden();
        await expect(entrada).not.toHaveAccessibleDescription(descripcion);
        const analisis = await new AxeBuilder({ page: pagina })
          .include('.campos-con-ayuda')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        assert.deepEqual(
          analisis.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => ({ id: v.id, nodos: v.nodes.map((n) => n.target) })),
          [],
        );
      }
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  console.log(
    'Campo aprobado en seis vistas: input/select/textarea reales, descripciones, error, teclado, foco y axe.',
  );
} finally {
  await navegador.close();
}
