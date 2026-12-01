import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';
import { app, ConfigService, cuentaVerificada, origen } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const bootstrap = '**/api/v1/sync/bootstrap*';
const pull = '**/api/v1/sync/pull*';
const cursor = (/** @type {import('@playwright/test').Request} */ peticion) =>
  new URL(peticion.url()).searchParams.get('cursor');

function esperarPermiso() {
  let liberar = () => {};
  const promesa = new Promise((resolve) => {
    liberar = () => resolve(undefined);
  });
  return { promesa, liberar };
}

/** @param {import('@playwright/test').Page} pagina */
function leerAvance(pagina) {
  return pagina.evaluate(async () => {
    const apertura = globalThis.indexedDB.open('nu-datos');
    const base = await new Promise((resolve, reject) => {
      apertura.onsuccess = () => resolve(apertura.result);
      apertura.onerror = () => reject(apertura.error);
    });
    try {
      const tx = base.transaction(['meta', 'remotos'], 'readonly');
      const parcial = tx.objectStore('meta').get('sync:descarga');
      const final = tx.objectStore('meta').get('sync:cursor');
      const filas = tx.objectStore('remotos').count();
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      return {
        parcial: parcial.result ? JSON.parse(parcial.result.valor).cursor : null,
        final: final.result?.valor ?? null,
        filas: filas.result,
      };
    } finally {
      base.close();
    }
  });
}

test(
  'Chromium reanuda el bootstrap tras cerrar y reintenta el mismo cursor ante un 500',
  {
    timeout: 90_000,
  },
  async () => {
    const temporales = path.join(RAIZ_REPOSITORIO, 'tmp/pwa');
    await mkdir(temporales, { recursive: true });
    const perfil = await mkdtemp(path.join(temporales, 'sync-continuidad-'));
    const servidor = await servirAppPrueba(origen);
    app.get(ConfigService).set('APP_ORIGIN', servidor.origen);
    const primeraPagina = esperarPermiso();
    const continuacion = esperarPermiso();
    const chrome = path.join(
      process.env['PROGRAMFILES'] ?? '',
      'Google/Chrome/Application/chrome.exe',
    );
    const lanzar = () =>
      chromium.launchPersistentContext(perfil, {
        headless: true,
        ...(existsSync(chrome) ? { channel: 'chrome' } : {}),
        serviceWorkers: 'block',
      });
    /** @type {import('@playwright/test').BrowserContext | undefined} */
    let contexto;
    try {
      const cuenta = await cuentaVerificada();
      contexto = await lanzar();
      await contexto.addInitScript(() => localStorage.setItem('nu_guia_completada', '1'));
      const pagina = contexto.pages()[0] ?? (await contexto.newPage());
      await pagina.route(bootstrap, async (ruta) => {
        if (cursor(ruta.request()) === null) {
          await primeraPagina.promesa;
          await ruta.continue();
        } else {
          // La primera página ya está en IndexedDB cuando el motor solicita esta continuación.
          await continuacion.promesa;
        }
      });
      await pagina.goto(`${servidor.origen}/acceso`);
      await pagina
        .getByLabel('Correo electrónico', { exact: true })
        .filter({ visible: true })
        .fill(cuenta.correo);
      await pagina
        .getByLabel('Contraseña', { exact: true })
        .filter({ visible: true })
        .fill(cuenta.password);
      const solicitudInicial = pagina.waitForRequest(bootstrap);
      await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      assert.equal(cursor(await solicitudInicial), null);

      // Chromium sin interfaz puede mantener ambas pestañas visibles. Ejercita el evento de la app.
      const otra = await contexto.newPage();
      await otra.bringToFront();
      await pagina.evaluate(() => {
        Object.defineProperty(globalThis.document, 'visibilityState', {
          configurable: true,
          value: 'hidden',
        });
        globalThis.document.dispatchEvent(new Event('visibilitychange'));
      });
      const solicitudPendiente = pagina.waitForRequest(bootstrap);
      primeraPagina.liberar();
      const pendiente = cursor(await solicitudPendiente);
      assert.ok(pendiente);
      const antes = await leerAvance(pagina);
      assert.equal(antes.parcial, pendiente);
      assert.equal(antes.final, null);
      assert.ok(antes.filas > 0);
      await contexto.close();
      continuacion.liberar();

      contexto = await lanzar();
      const reabierta = contexto.pages()[0] ?? (await contexto.newPage());
      /** @type {Array<string | null>} */
      const cursores = [];
      await reabierta.route(bootstrap, async (ruta) => {
        cursores.push(cursor(ruta.request()));
        if (cursores.length === 1)
          await ruta.fulfill({
            status: 500,
            json: { status: 500, code: 'ERROR_INTERNO', detail: 'Falla temporal sintética.' },
          });
        else await ruta.continue();
      });
      const primeraIncremental = reabierta.waitForRequest(pull);
      await reabierta.goto(`${servidor.origen}/inicio`);
      await expect(reabierta.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      assert.ok(cursor(await primeraIncremental));
      assert.deepEqual(cursores.slice(0, 2), [pendiente, pendiente]);
      assert.ok(cursores.every((valor) => valor !== null));
      const despues = await leerAvance(reabierta);
      assert.ok(despues.final);
      assert.ok(despues.filas > antes.filas);
    } finally {
      primeraPagina.liberar();
      continuacion.liberar();
      await contexto?.close();
      await servidor.cerrar();
      await rm(perfil, { force: true, recursive: true, maxRetries: 5 });
    }
  },
);
