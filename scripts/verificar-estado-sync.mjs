import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { crearApiAjustesPrueba, perfilAjustes } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const revision = process.argv.includes('--revision');
const capturas = fileURLToPath(
  new URL(`../docs/capturas/${revision ? 'T3.3d2' : 'T3.3d1'}/`, import.meta.url),
);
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
      api.estado.edicionClientes = revision;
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
      await pagina.evaluate(
        async ({ empresa_id, revision }) => {
          const apertura = globalThis.indexedDB.open('nu-datos');
          const base = await new Promise((resolve, reject) => {
            apertura.onsuccess = () => resolve(apertura.result);
            apertura.onerror = () => reject(new Error('No se pudo abrir la base sintética.'));
          });
          const tx = base.transaction('outbox', 'readwrite');
          const estados = revision
            ? ['error', 'error', 'error']
            : ['pendiente', 'sincronizando', 'error'];
          const incidencias = [
            {
              tipo: 'rechazo',
              code: 'LIMITE_DEL_PLAN',
              detail: 'Detalle privado sintético',
              limite: 'clientes',
              usado: 30,
              maximo: 30,
            },
            { tipo: 'conflicto', code: 'VERSION_CONFLICT', detail: 'Conflicto privado sintético' },
            { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Red sintética' },
          ];
          for (const [indice, estado] of estados.entries()) {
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
              ...(revision ? { incidencia: incidencias[indice] } : {}),
            });
          }
          await new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve(undefined);
            tx.onabort = () => reject(new Error('No se pudo preparar la cola sintética.'));
          });
          base.close();
        },
        { empresa_id: perfilAjustes.empresa.id, revision },
      );
      api.estado.syncBloqueado = true;
      await pagina.reload();
      await expect(pantalla.getByRole('status')).toContainText(
        'No tienes acceso para sincronizar.',
      );
      await expect(pantalla.locator('dd')).toHaveText(revision ? ['0', '0', '3'] : ['1', '1', '1']);
      assert.equal(
        await pantalla.evaluate((elemento) => elemento.scrollWidth <= elemento.clientWidth),
        true,
      );
      const enlace = pagina.getByRole('link', { name: 'Ver sincronización', exact: true });
      await expect(enlace).toBeVisible();
      await expect(boton).toBeEnabled();
      if (revision) {
        const bandeja = pantalla.getByRole('region', { name: 'Pendientes por revisar' });
        await expect(
          bandeja.getByText('Uso: 30. Máximo: 30.', { exact: false }).filter({ visible: true }),
        ).toBeVisible();
        await expect(
          bandeja
            .getByText('El registro cambió en otro dispositivo.', { exact: false })
            .filter({ visible: true }),
        ).toBeVisible();
        await expect(bandeja.getByText('Detalle privado sintético', { exact: false })).toHaveCount(
          0,
        );
        await expect(bandeja.getByText('Cliente sintético', { exact: true })).toHaveCount(0);
        await bandeja.scrollIntoViewIfNeeded();
      }
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `estado-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      if (revision) {
        const reintentar = pantalla
          .getByRole('button', { name: 'Volver a intentar', exact: true })
          .filter({ visible: true });
        await expect(reintentar).toHaveCount(1);
        const envio = pagina.waitForResponse(
          (respuesta) => new URL(respuesta.url()).pathname === '/api/v1/sync/push',
        );
        await reintentar.click();
        assert.equal((await envio).status(), 403);
        await expect(reintentar).toHaveCount(0);
        await expect(pantalla.locator('dd')).toHaveText(['1', '0', '2']);
      }
      await contexto.setOffline(true);
      await expect(pagina.getByText('Pendientes: 3.', { exact: true })).toBeVisible();
      await expect(boton).toBeDisabled();
      await expect(pantalla.getByRole('status').filter({ hasText: 'Sin conexión.' })).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  console.log(
    'Estado y revisión de sincronización comprobados en seis vistas: teclado, cola real, error y red. API sintético.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await api.cerrar();
}
