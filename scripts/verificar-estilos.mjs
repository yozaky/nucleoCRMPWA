import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const tarea = process.argv[2];
const origen = process.env['NUCLEO_APP_PRUEBA'] ?? 'http://localhost:8100';
const urlPrueba = new URL(origen);
assert.equal(urlPrueba.protocol, 'http:');
assert.ok(['localhost', '127.0.0.1'].includes(urlPrueba.hostname));
assert.equal(urlPrueba.pathname, '/');
assert.equal(urlPrueba.username + urlPrueba.password + urlPrueba.search + urlPrueba.hash, '');
if (tarea && !/^(?:T\d+\.\d+[a-z]?\d*|T-UX\.\d+[a-z]?\d*)$/.test(tarea))
  throw new Error('Usa verificar-estilos.mjs T2.4a, T-UX.2a o sin argumentos.');
const destino = tarea
  ? fileURLToPath(new URL(`../docs/capturas/${tarea}/`, import.meta.url))
  : undefined;
if (destino) await mkdir(destino, { recursive: true });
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
      // La galería no necesita API; una sesión ausente no es un error visual.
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
      pagina.on('pageerror', (e) => errores.push(e.message));
      await pagina.goto(`${origen}/dev/estilos`, { waitUntil: 'networkidle' });
      await expect(pagina.getByRole('heading', { name: 'Estilos', exact: true })).toBeVisible();
      assert.equal(await pagina.title(), 'Estilos | Núcleo');
      await expect(pagina.getByRole('main')).toHaveCount(1);
      await pagina.evaluate(async () => {
        await globalThis.document.fonts.ready;
      });
      const borde = await pagina
        .locator('ion-input')
        .first()
        .evaluate((e) => ({
          actual: globalThis.getComputedStyle(e).getPropertyValue('--border-color').trim(),
          esperado: globalThis.getComputedStyle(e).getPropertyValue('--nu-border').trim(),
        }));
      assert.equal(
        borde.actual,
        borde.esperado,
        'Los campos deben usar el borde con contraste AA.',
      );
      await expect(
        pagina.locator('nu-importe').filter({ hasText: '$999,999,999,999.99' }),
      ).toHaveCount(1);
      await expect(
        pagina.locator('nu-importe.nu-negativo').filter({ hasText: '-$0.01' }),
      ).toHaveCount(1);
      assert.deepEqual(await pagina.locator('nu-avatar-iniciales').allTextContents(), ['CP', 'TE']);
      await expect(pagina.locator('nu-estado-etiqueta')).toHaveCount(14);
      await expect(pagina.locator('nu-esqueleto-lista ion-skeleton-text')).toHaveCount(4);
      const campo = pagina.getByRole('textbox', { name: 'Nombre del cliente', exact: true });
      await campo.fill('');
      await campo.press('Tab');
      await expect(
        pagina.getByText('Escribe el nombre del cliente.', { exact: true }),
      ).toBeVisible();
      await campo.fill('Tienda Prueba');
      await pagina.getByRole('button', { name: 'Guardar ejemplo', exact: true }).click();
      await expect(pagina.locator('.aviso-formulario')).toHaveText(
        'Ejemplo guardado en esta vista.',
      );
      await pagina.getByRole('button', { name: 'Cliente (A a Z)', exact: true }).click();
      if (width >= 992)
        await expect(pagina.getByRole('columnheader').first()).toHaveAttribute(
          'aria-sort',
          'descending',
        );
      await expect(pagina.locator('tbody th').first()).toHaveText('Tienda Ejemplo');
      if (destino) {
        await pagina
          .getByRole('heading', { name: 'Botones y formulario', exact: true })
          .evaluate((e) => e.scrollIntoView({ block: 'start' }));
        await pagina.screenshot({
          path: path.join(destino, `${tema}-${width}x${height}-componentes.png`),
        });
      }
      await pagina.getByRole('button', { name: 'Crear cliente de ejemplo', exact: true }).click();
      await expect(pagina.locator('.aviso-formulario')).toHaveText(
        'Acción de ejemplo seleccionada.',
      );
      if (destino) {
        await pagina.locator('.iconos').evaluate((e) => e.scrollIntoView({ block: 'end' }));
        await pagina.screenshot({
          path: path.join(destino, `${tema}-${width}x${height}-finales.png`),
        });
      }
      await pagina.locator('ion-modal').evaluate((e) =>
        e.addEventListener(
          'didPresent',
          () => {
            e.setAttribute('data-presentado', 'si');
          },
          { once: true },
        ),
      );
      await pagina.getByRole('button', { name: 'Vista previa', exact: true }).click();
      await expect(pagina.locator('ion-modal')).toHaveAttribute('data-presentado', 'si');
      const dialogo = pagina.getByRole('dialog', {
        name: 'Vista previa del documento',
        exact: true,
      });
      await expect(dialogo).toBeVisible();
      assert.equal(
        await pagina
          .getByRole('button', { name: 'Cerrar vista previa', exact: true })
          .evaluate((e) => globalThis.getComputedStyle(e).borderRadius),
        '999px',
      );
      assert.equal(
        await pagina
          .locator('ion-modal ion-header')
          .evaluate((e) => globalThis.getComputedStyle(e).boxShadow),
        'none',
      );
      for (let i = 0; i < 3; i += 1) {
        await pagina.keyboard.press('Tab');
        assert.ok(
          await pagina.evaluate(() =>
            Boolean(globalThis.document.activeElement?.closest('ion-modal')),
          ),
          'El foco debe permanecer dentro del modal.',
        );
      }
      if (destino)
        await pagina.screenshot({
          path: path.join(destino, `${tema}-${width}x${height}-modal.png`),
        });
      await pagina.keyboard.press('Escape');
      await expect(dialogo).toBeHidden();
      const analisis = await new AxeBuilder({ page: pagina })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        analisis.violations
          .filter((v) => v.impact === 'critical' || v.impact === 'serious')
          .map((v) => ({ id: v.id, elementos: v.nodes.map((n) => n.target) })),
        [],
        `Accesibilidad de la galería: ${tema}, ${width}px.`,
      );
      const ancho = await pagina.evaluate(() => [
        globalThis.document.documentElement.scrollWidth,
        globalThis.document.documentElement.clientWidth,
      ]);
      assert.ok(ancho[0] !== undefined && ancho[1] !== undefined && ancho[0] <= ancho[1]);
      await contexto.close();
    }
  }
  assert.deepEqual(errores, []);
  console.log(
    'Galería comprobada en seis vistas: importes, estados, avatar, vacío, carga, validación, orden y foco del modal.',
  );
} finally {
  await navegador.close();
}
