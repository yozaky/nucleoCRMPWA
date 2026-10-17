import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { generarManifiestoPwa } from '../apps/app/scripts/configurar-pwa.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const www = path.join(raiz, 'apps/app/www');
const temporales = path.join(raiz, 'tmp/pwa');
await mkdir(temporales, { recursive: true });
const temporal = await mkdtemp(path.join(temporales, 'versiones-'));
const versionB = path.join(temporal, 'b');
const capturar = process.argv.includes('--capturas');
const capturas = path.join(raiz, 'docs/capturas/T2.7c');
if (capturar) await mkdir(capturas, { recursive: true });
const api = createServer((_peticion, respuesta) =>
  respuesta.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(
    JSON.stringify({
      type: 'about:blank',
      title: 'No autenticado',
      status: 401,
      code: 'NO_AUTENTICADO',
      detail: 'Inicia sesión para continuar.',
    }),
  ),
);
await new Promise((resolve, reject) => {
  api.once('error', reject);
  api.listen(0, '127.0.0.1', () => resolve(undefined));
});
const direccion = api.address();
assert.ok(direccion && typeof direccion !== 'string');
let directorio = www;
const servidor = await servirAppPrueba(`http://127.0.0.1:${direccion.port}`, {
  directorio: () => directorio,
});
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
try {
  await cp(www, versionB, { recursive: true });
  const indexB = (await readFile(path.join(versionB, 'index.html'), 'utf8')).replace(
    '</head>',
    '<meta name="nu-version-prueba" content="b"></head>',
  );
  await writeFile(path.join(versionB, 'index.html'), indexB);
  const controlA = JSON.parse(await readFile(path.join(www, 'ngsw.json'), 'utf8'));
  const config = JSON.parse(await readFile(path.join(raiz, 'apps/app/ngsw-config.json'), 'utf8'));
  const estructura = config.assetGroups.find(
    /** @param {{ name: string }} grupo */ (grupo) => grupo.name === 'estructura',
  );
  assert.ok(estructura);
  estructura.resources.files.push(
    ...controlA.assetGroups.find(
      /** @param {{ name: string }} grupo */ (grupo) => grupo.name === 'estructura',
    ).urls,
  );
  config.appData = { version_prueba: 'b' };
  await generarManifiestoPwa(versionB, config);
  navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  for (const colorScheme of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      directorio = www;
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
      });
      const pagina = await contexto.newPage();
      await pagina.addInitScript(() => {
        /** @type {unknown[]} */
        const eventos = [];
        Reflect.set(globalThis, '__eventosPwaPrueba', eventos);
        globalThis.navigator.serviceWorker.addEventListener('message', (evento) =>
          eventos.push(evento.data),
        );
      });
      await pagina.goto(`${servidor.origen}/acceso`);
      await expect(
        pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      await pagina.evaluate(async () => {
        await globalThis.navigator.serviceWorker.ready;
      });
      await pagina.waitForFunction(() => globalThis.navigator.serviceWorker.controller !== null);
      // Una navegación bajo control fija la versión A antes de cambiar los archivos servidos.
      await pagina.reload();
      await expect(
        pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      directorio = versionB;
      await pagina.evaluate(() => globalThis.document.dispatchEvent(new Event('visibilitychange')));
      const recargar = pagina.getByRole('button', { name: 'Recargar', exact: true });
      try {
        await expect(recargar).toBeVisible({ timeout: 15_000 });
      } catch (error) {
        const diagnostico = await pagina.evaluate(async () => ({
          estado: await (await fetch('/ngsw/state')).text(),
          eventos: Reflect.get(globalThis, '__eventosPwaPrueba'),
        }));
        await writeFile(
          path.join(temporales, 'diagnostico-actualizacion.json'),
          JSON.stringify(diagnostico, null, 2),
        );
        throw error;
      }
      await expect(pagina.locator('meta[name="nu-version-prueba"]')).toHaveCount(0);
      await expect(
        pagina.getByText('Hay una versión nueva. Guarda tus cambios antes de recargar.', {
          exact: true,
        }),
      ).toBeVisible();
      await recargar.focus();
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `actualizacion-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      if (width === 375 && colorScheme === 'light') {
        await pagina.getByRole('button', { name: 'Más tarde', exact: true }).click();
        await expect(recargar).toBeHidden();
        await expect(pagina.locator('meta[name="nu-version-prueba"]')).toHaveCount(0);
      } else {
        const carga = pagina.waitForEvent('load');
        await recargar.click();
        await carga;
        await expect(pagina.locator('meta[name="nu-version-prueba"]')).toHaveAttribute(
          'content',
          'b',
        );
        await expect(
          pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
        ).toBeVisible();
      }
      await contexto.close();
    }
  console.log(
    'Actualización real comprobada en seis vistas: versión A conservada hasta confirmar, posponer y recarga a B.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await new Promise((resolve, reject) => {
    api.close((error) => (error ? reject(error) : resolve(undefined)));
    api.closeAllConnections();
  });
  assert.equal(path.dirname(temporal), temporales);
  assert.ok(path.basename(temporal).startsWith('versiones-'));
  await rm(temporal, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
