import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const api = createServer((peticion, respuesta) => {
  respuesta.setHeader('Cache-Control', 'no-store');
  respuesta.setHeader('Content-Type', 'application/json');
  if (peticion.url?.startsWith('/api/v1/auth/refresh')) {
    respuesta.writeHead(401).end(
      JSON.stringify({
        type: 'about:blank',
        title: 'No autenticado',
        status: 401,
        code: 'NO_AUTENTICADO',
        detail: 'Inicia sesión para continuar.',
      }),
    );
  } else
    respuesta.end(
      JSON.stringify({ dato: 'Dato privado sintético que no debe almacenarse en CacheStorage.' }),
    );
});
await new Promise((resolve, reject) => {
  api.once('error', reject);
  api.listen(0, '127.0.0.1', () => resolve(undefined));
});
const direccion = api.address();
assert.ok(direccion && typeof direccion !== 'string');
const servidor = await servirAppPrueba(`http://127.0.0.1:${direccion.port}`);
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const perfiles = fileURLToPath(new URL('../tmp/pwa', import.meta.url));
await mkdir(perfiles, { recursive: true });
const perfil = await mkdtemp(path.join(perfiles, 'perfil-'));
/** @type {import('@playwright/test').BrowserContext | undefined} */
let contexto;
try {
  const manifest = JSON.parse(
    await readFile(new URL('../apps/app/www/manifest.webmanifest', import.meta.url), 'utf8'),
  );
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/?source=pwa');
  assert.equal(manifest.lang, 'es-MX');
  const ngsw = JSON.parse(
    await readFile(new URL('../apps/app/www/ngsw.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(ngsw.dataGroups, []);
  assert.ok(
    ngsw.assetGroups.some(
      /** @param {{ name: string, installMode: string }} grupo */ (grupo) =>
        grupo.name === 'modulos' && grupo.installMode === 'lazy',
    ),
  );
  assert.equal(existsSync(new URL('../apps/app/www/stats.json', import.meta.url)), false);
  // La instalación no está disponible en las ventanas privadas de newContext.
  contexto = await chromium.launchPersistentContext(perfil, {
    headless: true,
    reducedMotion: 'reduce',
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  const pagina = await contexto.newPage();
  await pagina.goto(`${servidor.origen}/?source=pwa`);
  await expect(pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true })).toBeVisible();
  await pagina.evaluate(async () => {
    await globalThis.navigator.serviceWorker.ready;
  });
  await pagina.waitForFunction(() => globalThis.navigator.serviceWorker.controller !== null);
  const cdp = await contexto.newCDPSession(pagina);
  const instalacion = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(
    instalacion.installabilityErrors,
    [],
    'Chromium debe admitir la instalación de la PWA.',
  );
  const resultado = await pagina.evaluate(async () => {
    const respuesta = await fetch('/api/v1/dato-prueba', {
      headers: { Authorization: 'Bearer credencial-sintetica' },
    });
    return respuesta.json();
  });
  assert.ok(resultado.dato.includes('sintético'));
  const rutasCache = await pagina.evaluate(async () => {
    const solicitudes = await Promise.all(
      (await globalThis.caches.keys()).map(async (clave) =>
        (await (await globalThis.caches.open(clave)).keys()).map(
          (peticion) => new URL(peticion.url).pathname,
        ),
      ),
    );
    return solicitudes.flat();
  });
  assert.equal(
    rutasCache.some((ruta) => ruta.startsWith('/api/')),
    false,
    'El API no debe entrar en CacheStorage.',
  );
  assert.ok(rutasCache.includes('/index.html'));
  await contexto.setOffline(true);
  await pagina.goto(`${servidor.origen}/?source=pwa`);
  await expect(pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true })).toBeVisible();
  assert.equal(
    await pagina.evaluate(async () => {
      try {
        const respuesta = await fetch('/api/v1/dato-prueba');
        return respuesta.ok;
      } catch {
        return false;
      }
    }),
    false,
    'Sin red no debe recuperarse el dato privado del API.',
  );
  console.log(
    'PWA instalable según Chromium; estructura abre sin red tras la primera visita; API excluido de la caché.',
  );
} finally {
  await contexto?.close();
  await servidor.cerrar();
  await new Promise((resolve, reject) => {
    api.close((error) => (error ? reject(error) : resolve(undefined)));
    api.closeAllConnections();
  });
  assert.equal(path.dirname(perfil), perfiles);
  assert.ok(path.basename(perfil).startsWith('perfil-'));
  await rm(perfil, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
