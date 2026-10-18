import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { crearApiAjustesPrueba, perfilAjustes } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturas = fileURLToPath(new URL('../docs/capturas/T3.3d1/', import.meta.url));
const capturar = process.argv.includes('--capturas');
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
const servidor = await servirAppPrueba(api.origen);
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
  for (const colorScheme of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      api.estado.syncBloqueado = false;
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      const pagina = await contexto.newPage();
      /** @type {string[]} */
      const errores = [];
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto(`${servidor.origen}/sincronizacion`);
      const pantalla = pagina.locator('nu-sync').filter({ visible: true });
      await expect(
        pantalla.getByRole('heading', { name: 'Sincronización', exact: true }),
      ).toBeVisible();
      await expect(pantalla.getByRole('status')).toHaveText('Sincronización al día.');
      const boton = pantalla.getByRole('button', { name: 'Sincronizar ahora', exact: true });
      await expect(boton).toBeEnabled();
      await boton.focus();
      const descarga = pagina.waitForResponse(
        (respuesta) => new URL(respuesta.url()).pathname === '/api/v1/sync/pull',
      );
      await pagina.keyboard.press('Enter');
      assert.equal((await descarga).status(), 200);
      await expect(pantalla.getByRole('status')).toHaveText('Sincronización al día.');

      // Fixture de contadores: no sustituye captura ni confirmación de cliente de T3.3d3.
      await pagina.evaluate(async (empresa_id) => {
        const apertura = globalThis.indexedDB.open('nu-datos');
        const base = await new Promise((resolve, reject) => {
          apertura.onsuccess = () => resolve(apertura.result);
          apertura.onerror = () => reject(new Error('No se pudo abrir la base sintética.'));
        });
        const tx = base.transaction('outbox', 'readwrite');
        for (const [indice, estado] of ['pendiente', 'sincronizando', 'error'].entries()) {
          const sufijo = String(indice + 10).padStart(12, '0');
          tx.objectStore('outbox').add({
            op_id: `019a0000-0000-7000-8000-${sufijo}`,
            empresa_id,
            tipo: 'cliente.crear',
            entidad: 'cliente',
            entidad_id: `019b0000-0000-7000-8000-${sufijo}`,
            base_version: null,
            datos: { tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' },
            creada_en: new Date().toISOString(),
            revision_local: 1,
            depende_de: null,
            intentos: 0,
            estado,
          });
        }
        await new Promise((resolve, reject) => {
          tx.oncomplete = () => resolve(undefined);
          tx.onabort = () => reject(new Error('No se pudo preparar la cola sintética.'));
        });
        base.close();
      }, perfilAjustes.empresa.id);
      api.estado.syncBloqueado = true;
      await pagina.reload();
      await expect(pantalla.getByRole('status')).toContainText(
        'No tienes acceso para sincronizar.',
      );
      await expect(pantalla.locator('dd')).toHaveText(['1', '1', '1']);
      assert.equal(
        await pantalla.evaluate((elemento) => elemento.scrollWidth <= elemento.clientWidth),
        true,
      );
      const enlace = pagina.getByRole('link', { name: 'Ver sincronización', exact: true });
      await expect(enlace).toBeVisible();
      await expect(boton).toBeEnabled();
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `estado-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      await contexto.setOffline(true);
      await expect(pagina.getByText('Pendientes: 3.', { exact: true })).toBeVisible();
      await expect(boton).toBeDisabled();
      await expect(pantalla.getByRole('status')).toContainText('Sin conexión.');
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  console.log(
    'Estado de sincronización comprobado en seis vistas: manual con teclado, cola real, error y red. API sintético.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await api.cerrar();
}
