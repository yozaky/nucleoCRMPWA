import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { documentosRegistroRespuestaSchema } from '../packages/shared/dist/index.js';

const destino = fileURLToPath(new URL('../docs/capturas/T2.6b/', import.meta.url));
const capturar = process.argv.includes('--capturas');
if (capturar) await mkdir(destino, { recursive: true });
const documentos = documentosRegistroRespuestaSchema.parse({
  borrador: true,
  terminos: {
    version: 'prueba-2',
    contenido:
      'BORRADOR: requiere revisión de un abogado. Términos sintéticos para comprobar su lectura antes del registro.',
  },
  encargo: {
    version: 'prueba-2',
    contenido:
      'BORRADOR: requiere revisión de un abogado. Encargo sintético de tratamiento de datos.',
  },
  aviso_privacidad: {
    version: 'prueba-3',
    integral:
      'BORRADOR: requiere revisión de un abogado. Aviso integral sintético para estas pruebas.',
    simplificado: 'BORRADOR: requiere revisión de un abogado. Aviso simplificado sintético.',
  },
});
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
        const ruta = new URL(route.request().url()).pathname;
        if (ruta.endsWith('/auth/documentos')) return route.fulfill({ json: documentos });
        if (ruta.endsWith('/auth/registro')) {
          envios++;
          assert.deepEqual(route.request().postDataJSON(), {
            nombre: 'Persona sintética',
            nombre_empresa: 'Negocio sintético',
            correo: 'persona@ejemplo.invalid',
            password: 'Frase sintética segura 42',
            acepta_terminos: true,
            acepta_aviso_privacidad: true,
            terminos_version: 'prueba-2',
            aviso_privacidad_version: 'prueba-3',
          });
          return route.fulfill({
            status: 202,
            json: {
              mensaje: 'Si el correo puede registrarse, recibirás un enlace para verificarlo.',
            },
          });
        }
        return route.fulfill({
          status: 401,
          json: {
            type: 'about:blank',
            title: 'No autenticado',
            status: 401,
            code: 'NO_AUTENTICADO',
            detail: 'Inicia sesión para continuar.',
          },
        });
      });
      const page = await context.newPage();
      await page.goto('http://localhost:8100/acceso/registro');
      await expect(
        page.getByRole('heading', { name: 'Crear cuenta y negocio', exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toBeEnabled();
      await expect(page.getByRole('main')).toHaveCount(1);
      if (capturar)
        await page.screenshot({
          animations: 'disabled',
          path: path.join(destino, `registro-${width}-${colorScheme}.png`),
        });
      for (const [label, value] of [
        ['Tu nombre', 'Persona sintética'],
        ['Nombre del negocio', 'Negocio sintético'],
        ['Correo electrónico', 'PERSONA@ejemplo.invalid'],
        ['Contraseña', 'Frase sintética segura 42'],
      ]) {
        if (!label || !value) throw new Error('Falta el campo.');
        await page.getByLabel(label, { exact: true }).fill(value);
      }
      await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
      assert.equal(envios, 0);
      await expect(page.getByText('Acepta los términos para crear la cuenta.')).toBeVisible();
      const leer = page.getByRole('button', { name: 'Leer términos y encargo', exact: true });
      await page.locator('ion-modal').evaluate((e) =>
        e.addEventListener('didPresent', () => e.setAttribute('data-presentado', 'si'), {
          once: true,
        }),
      );
      await leer.click();
      await expect(page.locator('ion-modal')).toHaveAttribute('data-presentado', 'si');
      const dialogo = page.getByRole('dialog', { name: 'Documentos del registro', exact: true });
      await expect(dialogo).toBeVisible();
      await expect(page.locator('ion-modal').getByText(documentos.encargo.contenido)).toBeVisible();
      for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Tab');
        assert.ok(
          await page.evaluate(() =>
            Boolean(globalThis.document.activeElement?.closest('ion-modal')),
          ),
        );
      }
      if (capturar)
        await page.screenshot({
          animations: 'disabled',
          path: path.join(destino, `documento-${width}-${colorScheme}.png`),
        });
      await page.keyboard.press('Escape');
      await expect(dialogo).toBeHidden();
      await page
        .getByRole('checkbox', {
          name: 'Acepto los términos y el encargo de tratamiento de datos',
          exact: true,
        })
        .click();
      await page
        .getByRole('checkbox', { name: 'Acepto el aviso de privacidad', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Crear cuenta', exact: true })
        .scrollIntoViewIfNeeded();
      if (capturar)
        await page.screenshot({
          animations: 'disabled',
          path: path.join(destino, `aceptaciones-${width}-${colorScheme}.png`),
        });
      await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText(
        'Si el correo puede registrarse, recibirás un enlace para verificarlo.',
      );
      assert.equal(envios, 1);
      await expect(page.getByLabel('Contraseña', { exact: true })).toHaveCount(0);
      await context.close();
    }
  }
  console.log(
    'Registro y lectura de documentos verificados en seis vistas; aceptaciones y versiones comprobadas. HTTP simulado.',
  );
} finally {
  await browser.close();
}
