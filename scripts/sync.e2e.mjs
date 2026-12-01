import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { syncPushEntradaSchema } from '../packages/shared/dist/index.js';
import {
  app,
  cliente,
  ConfigService,
  cuentaVerificada,
  empresaDelCorreo,
  origen,
} from './auth-fixture.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const ejecutar = promisify(execFile);
const caos = process.argv.includes('--caos');

test(
  caos
    ? 'pierde la respuesta después de aplicar push y reintenta la misma operación sin duplicar'
    : 'captura sin red, sincroniza entre pestañas y confirma una sola escritura en nucleo_test',
  { timeout: 240_000 },
  async () => {
    const temporales = path.join(raiz, 'tmp/pwa');
    await mkdir(temporales, { recursive: true });
    const temporal = await mkdtemp(path.join(temporales, 'sync-real-'));
    const capturas = path.join(raiz, 'docs/capturas/T3.3d3');
    const capturar = process.argv.includes('--capturas');
    if (capturar) await mkdir(capturas, { recursive: true });
    /** @type {Awaited<ReturnType<typeof servirAppPrueba>> | undefined} */
    let servidor;
    /** @type {import('@playwright/test').Browser | undefined} */
    let navegador;
    try {
      // El arnés debe quedar fuera del build del producto, aunque tenga su propia ruta de desarrollo.
      const www = path.join(raiz, 'apps/app/www');
      for (const archivo of await readdir(www))
        if (archivo.endsWith('.js'))
          assert.ok(
            !(await readFile(path.join(www, archivo), 'utf8')).includes(
              'Prueba real de sincronización',
            ),
          );
      await ejecutar(
        process.execPath,
        [
          path.join(raiz, 'apps/app/node_modules/@angular/cli/bin/ng.js'),
          'build',
          '--configuration',
          'development',
          '--aot',
          '--delete-output-path=false',
          '--output-path',
          temporal,
        ],
        { cwd: path.join(raiz, 'apps/app'), maxBuffer: 4 * 1024 * 1024 },
      );
      const build = existsSync(path.join(temporal, 'index.html'))
        ? temporal
        : path.join(temporal, 'browser');
      servidor = await servirAppPrueba(origen, { directorio: () => build });
      app.get(ConfigService).set('APP_ORIGIN', servidor.origen);
      const cuenta = await cuentaVerificada();
      const identidad = await empresaDelCorreo(cuenta.correo);
      assert.ok(identidad);
      const edge = path.join(
        process.env['PROGRAMFILES(X86)'] ?? '',
        'Microsoft/Edge/Application/msedge.exe',
      );
      navegador = await chromium.launch({
        headless: true,
        ...(existsSync(edge) ? { channel: 'msedge' } : {}),
      });
      const temas = caos
        ? /** @type {const} */ (['light'])
        : /** @type {const} */ (['light', 'dark']);
      for (const colorScheme of temas)
        for (const [width, height] of caos
          ? [[375, 812]]
          : [
              [375, 812],
              [768, 1024],
              [1280, 800],
            ]) {
          assert.ok(width && height);
          const contexto = await navegador.newContext({
            colorScheme,
            viewport: { width, height },
            reducedMotion: 'reduce',
            serviceWorkers: 'block',
          });
          await contexto.addInitScript(() => {
            if (globalThis.location.origin === 'null') return;
            globalThis.localStorage.setItem('nu_guia_completada', '1');
          });
          /** @type {string[]} */
          const errores = [];
          contexto.on('page', (pagina) =>
            pagina.on('pageerror', (error) => errores.push(error.message)),
          );
          /** @type {Set<import('@playwright/test').Request>} */
          const activos = new Set();
          let maximo = 0;
          /** @type {Array<{operaciones: import('../packages/shared/dist/index.js').OperacionPush[]}>} */
          const envios = [];
          contexto.on('request', (peticion) => {
            if (new URL(peticion.url()).pathname !== '/api/v1/sync/push') return;
            activos.add(peticion);
            maximo = Math.max(maximo, activos.size);
            envios.push(syncPushEntradaSchema.parse(peticion.postDataJSON()));
          });
          contexto.on('requestfinished', (peticion) => activos.delete(peticion));
          contexto.on('requestfailed', (peticion) => activos.delete(peticion));
          const primera = await contexto.newPage();
          await primera.goto(`${servidor.origen}/acceso`);
          await primera
            .getByLabel('Correo electrónico', { exact: true })
            .filter({ visible: true })
            .fill(cuenta.correo);
          await primera
            .getByLabel('Contraseña', { exact: true })
            .filter({ visible: true })
            .fill(cuenta.password);
          await primera.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
          await expect(primera.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
          await primera.goto(`${servidor.origen}/dev/sync`);
          await expect(primera.getByText('Sincronización al día.', { exact: true })).toBeVisible();
          const segunda = await contexto.newPage();
          await segunda.goto(`${servidor.origen}/dev/sync`);
          await expect(segunda.getByText('Sincronización al día.', { exact: true })).toBeVisible();
          let respuestaCortada = false;
          if (caos)
            await contexto.route('**/api/v1/sync/push', async (ruta) => {
              if (respuestaCortada) {
                await ruta.continue();
                return;
              }
              respuestaCortada = true;
              // El API real confirma la transacción; solo se pierde la respuesta hacia la app.
              const respuesta = await ruta.fetch();
              assert.equal(respuesta.status(), 200);
              await ruta.abort('failed');
            });
          await contexto.setOffline(true);
          const nombre = `Cliente sintético ${width} ${colorScheme === 'light' ? 'claro' : 'oscuro'}`;
          await primera.getByLabel('Nombre sintético', { exact: true }).fill(nombre);
          await primera
            .getByRole('button', { name: 'Guardar cliente sintético', exact: true })
            .click();
          const fila = (/** @type {import('@playwright/test').Page} */ pagina) =>
            pagina
              .locator('nu-dev-sync ion-item,nu-dev-sync tbody tr')
              .filter({ hasText: nombre })
              .filter({ visible: true });
          await expect(fila(primera)).toContainText('Pendiente de enviar');
          await expect(fila(segunda)).toContainText('Pendiente de enviar');
          assert.equal(envios.length, 0);
          await cliente.query('BEGIN');
          try {
            await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [identidad.id]);
            const antes = await cliente.query(
              'SELECT count(*) AS cantidad FROM cliente WHERE empresa_id=$1 AND nombre=$2',
              [identidad.id, nombre],
            );
            assert.equal(antes.rows[0]?.cantidad, '0');
          } finally {
            await cliente.query('ROLLBACK');
          }
          if (capturar)
            await primera.screenshot({
              path: path.join(capturas, `cliente-${width}-${colorScheme}.png`),
              animations: 'disabled',
            });
          await contexto.setOffline(false);
          await expect(fila(primera)).toContainText('Sincronizado', { timeout: 15_000 });
          await expect(fila(segunda)).toContainText('Sincronizado', { timeout: 15_000 });
          await expect(primera.getByText('Sincronización al día.', { exact: true })).toBeVisible();
          await expect(segunda.getByText('Sincronización al día.', { exact: true })).toBeVisible();
          await Promise.all(
            [primera, segunda].map((pagina) =>
              pagina.getByRole('button', { name: 'Sincronizar ahora', exact: true }).click(),
            ),
          );
          await expect(primera.getByText('Sincronización al día.', { exact: true })).toBeVisible();
          await expect(segunda.getByText('Sincronización al día.', { exact: true })).toBeVisible();
          assert.equal(maximo, 1);
          assert.equal(envios.length, caos ? 2 : 1);
          if (caos) {
            assert.equal(respuestaCortada, true);
            assert.deepEqual(envios[1], envios[0]);
          }
          const op = envios[0]?.operaciones[0];
          assert.ok(op);
          assert.equal(envios[0]?.operaciones.length, 1);
          await cliente.query('BEGIN');
          try {
            await cliente.query("SELECT set_config('app.empresa_id',$1,true)", [identidad.id]);
            const finales = await cliente.query(
              'SELECT count(*) AS cantidad,min(version) AS version FROM cliente WHERE empresa_id=$1 AND nombre=$2',
              [identidad.id, nombre],
            );
            assert.equal(finales.rows[0]?.cantidad, '1');
            assert.equal(finales.rows[0]?.version, 1);
            const operaciones = await cliente.query(
              'SELECT count(*) AS cantidad FROM operacion_sync WHERE empresa_id=$1 AND op_id=$2',
              [identidad.id, op.op_id],
            );
            assert.equal(operaciones.rows[0]?.cantidad, '1');
          } finally {
            await cliente.query('ROLLBACK');
          }
          assert.deepEqual(errores, []);
          await contexto.close();
        }
    } finally {
      await navegador?.close();
      await servidor?.cerrar();
      assert.equal(path.dirname(temporal), temporales);
      assert.ok(path.basename(temporal).startsWith('sync-real-'));
      await rm(temporal, { recursive: true, force: true });
    }
  },
);
