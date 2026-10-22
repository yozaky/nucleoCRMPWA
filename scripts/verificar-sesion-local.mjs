import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { clienteSchema, operacionPushSchema } from '../packages/shared/dist/index.js';
import { generarManifiestoPwa } from '../apps/app/scripts/configurar-pwa.mjs';
import { crearApiAjustesPrueba, perfilAjustes } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const www = path.join(raiz, 'apps/app/www');
const temporales = path.join(raiz, 'tmp/pwa');
await mkdir(temporales, { recursive: true });
const temporal = await mkdtemp(path.join(temporales, 'sesion-local-'));
const versionB = path.join(temporal, 'b');
const capturar = process.argv.includes('--capturas');
const capturas = path.join(raiz, 'docs/capturas/T3.3c2b2');
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
// Este flujo prueba conservación/descarte de cola; la sincronización se verifica por separado.
api.estado.syncBloqueado = true;
let directorio = www;
const servidor = await servirAppPrueba(api.origen, { directorio: () => directorio });
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);

/** Inspección del almacén real; no sustituye la captura de cliente de T3.3d.
 * @param {import('@playwright/test').Page} pagina
 */
async function leerLocal(pagina) {
  return pagina.evaluate(async () => {
    const apertura = globalThis.indexedDB.open('nu-datos');
    const base = await new Promise((resolve, reject) => {
      apertura.onsuccess = () => resolve(apertura.result);
      apertura.onerror = () => reject(new Error('No se pudo inspeccionar la base de prueba.'));
    });
    const transaccion = base.transaction(['meta', 'outbox', 'cliente'], 'readonly');
    const meta = transaccion.objectStore('meta').getAll();
    const cola = transaccion.objectStore('outbox').getAll();
    const clientes = transaccion.objectStore('cliente').count();
    await new Promise((resolve, reject) => {
      transaccion.oncomplete = () => resolve(undefined);
      transaccion.onabort = () => reject(new Error('No se pudo leer la base de prueba.'));
    });
    base.close();
    return { meta: meta.result, cola: cola.result, clientes: clientes.result };
  });
}

/** Prepara un pendiente válido sin adelantar la interfaz de CRM de T4.
 * @param {import('@playwright/test').Page} pagina
 */
async function prepararPendiente(pagina) {
  const fecha = new Date().toISOString();
  const id = '019a0000-0000-7000-8000-000000000090';
  const entrada = { tipo: 'persona', nombre: 'Cliente sintético pendiente', ciclo: 'cliente' };
  const cliente = clienteSchema.parse({
    ...entrada,
    id,
    empresa_id: perfilAjustes.empresa.id,
    creado_en: fecha,
    actualizado_en: fecha,
    eliminado_en: null,
    creado_por: perfilAjustes.membresia.id,
    actualizado_por: perfilAjustes.membresia.id,
    version: 1,
    origen: 'manual',
    saldo_cache: '0.00',
    aviso_entregado_en: null,
    bloqueado_en: null,
    anonimizado_en: null,
    razon_social: null,
    rfc: null,
    regimen_fiscal: null,
    cp_fiscal: null,
    uso_cfdi_defecto: null,
    correo: null,
    telefono: null,
    whatsapp: null,
    responsable_id: perfilAjustes.membresia.id,
    limite_credito: null,
    dias_credito: 0,
    acepta_contacto: true,
  });
  const fila = {
    empresa_id: cliente.empresa_id,
    id,
    datos: cliente,
    version_servidor: null,
    revision_local: 1,
    estado_sync: 'pendiente',
    eliminado_en: null,
  };
  const operacion = {
    ...operacionPushSchema.parse({
      op_id: '019a0000-0000-7000-8000-000000000091',
      tipo: 'cliente.crear',
      entidad: 'cliente',
      entidad_id: id,
      base_version: null,
      datos: entrada,
      creada_en: fecha,
    }),
    empresa_id: cliente.empresa_id,
    revision_local: 1,
    depende_de: null,
    intentos: 0,
    estado: 'pendiente',
  };
  await pagina.evaluate(async (serializada) => {
    const { fila, operacion } = JSON.parse(serializada);
    const apertura = globalThis.indexedDB.open('nu-datos');
    const base = await new Promise((resolve, reject) => {
      apertura.onsuccess = () => resolve(apertura.result);
      apertura.onerror = () => reject(new Error('No se pudo preparar la base de prueba.'));
    });
    const transaccion = base.transaction(['cliente', 'outbox'], 'readwrite');
    transaccion.objectStore('cliente').put(fila);
    transaccion.objectStore('outbox').add(operacion);
    await new Promise((resolve, reject) => {
      transaccion.oncomplete = () => resolve(undefined);
      transaccion.onabort = () => reject(new Error('No se pudo guardar el pendiente sintético.'));
    });
    base.close();
  }, JSON.stringify({ fila, operacion }));
}

/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
try {
  await cp(www, versionB, { recursive: true });
  const indexB = (await readFile(path.join(versionB, 'index.html'), 'utf8')).replace(
    '</head>',
    '<meta name="nu-version-prueba" content="b"></head>',
  );
  await writeFile(path.join(versionB, 'index.html'), indexB);
  const manifiesto = JSON.parse(await readFile(path.join(www, 'ngsw.json'), 'utf8'));
  const config = JSON.parse(await readFile(path.join(raiz, 'apps/app/ngsw-config.json'), 'utf8'));
  config.assetGroups
    .find(/** @param {{name: string}} grupo */ (grupo) => grupo.name === 'estructura')
    .resources.files.push(
      ...manifiesto.assetGroups.find(
        /** @param {{name: string}} grupo */ (grupo) => grupo.name === 'estructura',
      ).urls,
    );
  config.appData = { sesion_local_prueba: 'b' };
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
      api.estado.activa = true;
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
      });
      const pagina = await contexto.newPage();
      /** @type {string[]} */
      const errores = [];
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto(`${servidor.origen}/ajustes`);
      await expect(pagina.getByText('ajustes@example.invalid', { exact: true })).toBeVisible();
      await pagina.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await pagina.waitForFunction(() => navigator.serviceWorker.controller !== null);
      // Los módulos visitados se guardan después de que el worker toma el control.
      await pagina.reload();
      await expect(pagina.getByText('ajustes@example.invalid', { exact: true })).toBeVisible();
      await prepararPendiente(pagina);
      const anterior = await leerLocal(pagina);
      assert.equal(anterior.cola.length, 1);
      assert.ok(!JSON.stringify(anterior.meta).includes('ajustes@example.invalid'));
      assert.ok(!JSON.stringify(anterior.meta).includes('access_token'));
      const cdp = await contexto.newCDPSession(pagina);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await contexto.setOffline(true);
      await pagina.reload();
      const ajustes = pagina.locator('nu-ajustes').filter({ visible: true });
      await expect(ajustes.getByRole('heading', { name: 'Acceso sin conexión' })).toBeVisible();
      await expect(
        pagina.getByText('Los datos guardados están disponibles.', { exact: false }),
      ).toBeVisible();
      await expect(pagina.getByText('ajustes@example.invalid', { exact: true })).toHaveCount(0);
      assert.deepEqual((await leerLocal(pagina)).cola, anterior.cola);
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `lectura-${width}-${colorScheme}.png`),
        });
      await ajustes.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
      const alerta = pagina.getByRole('alertdialog');
      await expect(alerta).toBeVisible();
      await expect(alerta).toContainText('Hay 1 cambio sin enviar.');
      const descartar = alerta.getByRole('button', {
        name: 'Cerrar y descartar cambios',
        exact: true,
      });
      await descartar.focus();
      const caja = await descartar.boundingBox();
      assert.ok(caja && caja.height >= 44);
      assert.equal(
        await descartar.evaluate((boton) => {
          const estilo = globalThis.getComputedStyle(boton);
          return (
            estilo.getPropertyValue('--nu-danger').trim() ===
              globalThis
                .getComputedStyle(globalThis.document.documentElement)
                .getPropertyValue('--nu-danger')
                .trim() && estilo.borderTopWidth === '1px'
          );
        }),
        true,
      );
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `cierre-${width}-${colorScheme}.png`),
        });
      await alerta.getByRole('button', { name: 'Seguir aquí', exact: true }).click();
      await expect(alerta).toHaveCount(0);
      await expect(ajustes.getByRole('heading', { name: 'Acceso sin conexión' })).toBeVisible();
      assert.deepEqual((await leerLocal(pagina)).cola, anterior.cola);
      await contexto.setOffline(false);
      await pagina.reload();
      await expect(pagina.getByText('ajustes@example.invalid', { exact: true })).toBeVisible();
      directorio = versionB;
      await pagina.evaluate(() => globalThis.document.dispatchEvent(new Event('visibilitychange')));
      const actualizar = pagina.getByRole('button', { name: 'Recargar', exact: true });
      await expect(actualizar).toBeVisible({ timeout: 15_000 });
      await actualizar.click();
      await expect(alerta).toBeVisible();
      await expect(alerta).toContainText('Se conservarán en este dispositivo al recargar.');
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `recarga-${width}-${colorScheme}.png`),
        });
      await alerta.getByRole('button', { name: 'Seguir aquí', exact: true }).click();
      assert.deepEqual((await leerLocal(pagina)).cola, anterior.cola);
      await actualizar.click();
      await alerta.getByRole('button', { name: 'Recargar', exact: true }).click();
      await expect(pagina.locator('meta[name="nu-version-prueba"]')).toHaveAttribute(
        'content',
        'b',
      );
      await expect(pagina.getByText('ajustes@example.invalid', { exact: true })).toBeVisible();
      assert.deepEqual((await leerLocal(pagina)).cola, anterior.cola);
      await pagina
        .locator('nu-ajustes')
        .filter({ visible: true })
        .getByRole('button', { name: 'Cerrar sesión', exact: true })
        .click();
      await alerta.getByRole('button', { name: 'Cerrar y descartar cambios', exact: true }).click();
      await expect(
        pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      assert.deepEqual(await leerLocal(pagina), { meta: [], cola: [], clientes: 0 });
      await contexto.setOffline(true);
      await pagina.goto(`${servidor.origen}/ajustes`);
      await expect(
        pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  console.log(
    'Sesión local, cierre y actualización con pendientes comprobados en seis vistas y PWA real.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await api.cerrar();
  assert.equal(path.dirname(temporal), temporales);
  assert.ok(path.basename(temporal).startsWith('sesion-local-'));
  await rm(temporal, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
