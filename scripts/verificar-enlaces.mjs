import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const destino = fileURLToPath(new URL('../docs/capturas/T2.6c/', import.meta.url));
const capturar = process.argv.includes('--capturas');
const capturarRespuesta = process.argv.includes('--capturas-respuesta');
const destinoRespuesta = fileURLToPath(new URL('../docs/capturas/T2.6d/', import.meta.url));
if (capturarRespuesta) await mkdir(destinoRespuesta, { recursive: true });
if (capturar) await mkdir(destino, { recursive: true });
const token = 'a'.repeat(43);
const rutas = [
  {
    ruta: 'olvide-password',
    titulo: 'Recuperar contraseña',
    endpoint: 'olvide-password',
    accion: 'Solicitar enlace',
    enlace: false,
  },
  {
    ruta: 'reenviar',
    titulo: 'Reenviar verificación',
    endpoint: 'reenviar-verificacion',
    accion: 'Solicitar enlace',
    enlace: false,
  },
  {
    ruta: 'verificar',
    titulo: 'Verificar correo',
    endpoint: 'verificar-correo',
    accion: 'Verificar correo',
    enlace: true,
  },
  {
    ruta: 'restablecer',
    titulo: 'Restablecer contraseña',
    endpoint: 'restablecer-password',
    accion: 'Guardar contraseña',
    enlace: true,
  },
];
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
      for (const caso of rutas) {
        const context = await browser.newContext({
          viewport: { width, height },
          colorScheme,
          reducedMotion: 'reduce',
        });
        let envios = 0;
        await context.route('**/api/v1/**', async (route) => {
          assert.equal(new URL(route.request().url()).hash, '');
          if (route.request().url().endsWith(`/auth/${caso.endpoint}`)) {
            envios++;
            assert.deepEqual(
              route.request().postDataJSON(),
              caso.enlace
                ? {
                    token,
                    ...(caso.ruta === 'restablecer'
                      ? { password: 'Otra frase sintética segura 84' }
                      : {}),
                  }
                : { correo: 'persona@ejemplo.invalid' },
            );
            return route.fulfill({
              json: {
                mensaje: caso.enlace
                  ? 'Operación confirmada. Ya puedes iniciar sesión.'
                  : 'Si la cuenta puede recibir este enlace, lo enviaremos a su correo.',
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
        /** @type {string[]} */
        const errores = [];
        page.on('pageerror', (error) => errores.push(error.message));
        const url = `http://localhost:8100/acceso/${caso.ruta}`;
        await page.goto(`${url}${caso.enlace ? `#token=${token}` : ''}`);
        await expect(page.getByRole('heading', { name: caso.titulo, exact: true })).toBeVisible();
        assert.equal(page.url(), url);
        assert.equal(envios, 0, 'Abrir el enlace no debe consumirlo.');
        await expect(page.getByRole('main')).toHaveCount(1);
        if (capturar)
          await page.screenshot({
            path: path.join(destino, `${caso.ruta}-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
        if (!caso.enlace) {
          await page.getByRole('button', { name: caso.accion, exact: true }).click();
          assert.equal(envios, 0);
          await page
            .getByLabel('Correo electrónico', { exact: true })
            .fill('PERSONA@ejemplo.invalid');
          await page.getByLabel('Correo electrónico', { exact: true }).press('Enter');
        } else if (caso.ruta === 'restablecer') {
          const campo = page.getByLabel('Contraseña nueva', { exact: true });
          await campo.fill('password123');
          await page.getByRole('button', { name: caso.accion, exact: true }).click();
          assert.equal(envios, 0);
          await expect(
            page.getByText('Usa de 10 a 128 caracteres y evita contraseñas muy comunes.'),
          ).toBeVisible();
          await campo.fill('Otra frase sintética segura 84');
          await campo.press('Enter');
        } else {
          await page.getByRole('button', { name: caso.accion, exact: true }).click();
        }
        await expect(page.getByRole('status')).toHaveText(
          caso.enlace
            ? 'Operación confirmada. Ya puedes iniciar sesión.'
            : 'Si la cuenta puede recibir este enlace, lo enviaremos a su correo.',
        );
        assert.equal(envios, 1);
        assert.deepEqual(errores, []);
        if (!caso.enlace) {
          if (capturarRespuesta && caso.ruta === 'olvide-password')
            await page.screenshot({
              path: path.join(destinoRespuesta, `respuesta-${width}-${colorScheme}.png`),
              animations: 'disabled',
            });
          await page.getByRole('button', { name: 'Solicitar otro enlace', exact: true }).click();
          await expect(page.getByLabel('Correo electrónico', { exact: true })).toHaveValue('');
          assert.equal(envios, 1, 'Elegir otro correo no debe reenviar automáticamente.');
        }
        if (caso.enlace) {
          await page.goto(`${url}#token=corto`);
          await expect(page.getByRole('alert')).toHaveText(
            'El enlace no es válido. Solicita uno nuevo.',
          );
          await expect(page.getByRole('button', { name: caso.accion, exact: true })).toHaveCount(0);
          assert.equal(page.url(), url);
          assert.equal(envios, 1);
        }
        await context.close();
      }
    }
  }
  console.log(
    'Cuatro pantallas de enlaces verificadas en seis vistas: teclado, tokens retirados y confirmación explícita. HTTP simulado.',
  );
} finally {
  await browser.close();
}
