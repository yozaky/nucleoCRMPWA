import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const destino = fileURLToPath(new URL('../docs/capturas/T2.7b/', import.meta.url));
const capturar = process.argv.includes('--capturas');
if (capturar) await mkdir(destino, { recursive: true });
const servidor = await servirAppPrueba('http://127.0.0.1:3000');
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
try {
  navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  for (const plataforma of ['android', 'iphone'])
    for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
      for (const [width, height] of [
        [375, 812],
        [768, 1024],
        [1280, 800],
      ]) {
        assert.ok(width && height);
        // Solo esta revisión visual simula la plataforma y el evento; e2e:pwa usa el worker real.
        const contexto = await navegador.newContext({
          colorScheme,
          viewport: { width, height },
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
          userAgent:
            plataforma === 'iphone'
              ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
              : 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36',
        });
        await contexto.route('**/api/v1/**', async (ruta) =>
          ruta.fulfill({
            status: 401,
            json: {
              type: 'about:blank',
              title: 'No autenticado',
              status: 401,
              code: 'NO_AUTENTICADO',
              detail: 'Inicia sesión para continuar.',
            },
          }),
        );
        const pagina = await contexto.newPage();
        await pagina.goto(`${servidor.origen}/acceso`);
        await expect(
          pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
        ).toBeVisible();
        if (plataforma === 'android') {
          assert.equal(
            await pagina.evaluate(() => {
              const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
                prompt: async () => ({ outcome: 'dismissed' }),
              });
              globalThis.dispatchEvent(evento);
              return evento.defaultPrevented;
            }),
            true,
          );
        }
        const panel = pagina.getByRole('region', { name: 'Núcleo en tu dispositivo', exact: true });
        await expect(panel).toBeVisible();
        await panel.scrollIntoViewIfNeeded();
        if (plataforma === 'iphone') await expect(panel.getByRole('listitem')).toHaveCount(3);
        else await panel.getByRole('button', { name: 'Instalar Núcleo', exact: true }).focus();
        if (capturar)
          await pagina.screenshot({
            path: path.join(destino, `${plataforma}-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
        if (plataforma === 'android') {
          await panel.getByRole('button', { name: 'Instalar Núcleo', exact: true }).click();
          await expect(panel.getByRole('status')).toHaveText(
            'Puedes instalar Núcleo después desde el menú del navegador.',
          );
          await expect(panel.getByRole('button')).toHaveCount(0);
        }
        await pagina.evaluate(() => globalThis.dispatchEvent(new Event('appinstalled')));
        await expect(panel).toHaveCount(0);
        await contexto.close();
      }
    }
  console.log(
    'Instalación revisada en doce vistas: Android/iPhone, ambos temas, teclado y ocultación tras instalar. Eventos simulados.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
}
