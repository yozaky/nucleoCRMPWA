import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const ejecutar = promisify(execFile);
const raiz = fileURLToPath(new URL('../', import.meta.url));
const app = path.join(raiz, 'apps/app');
const temporales = path.join(raiz, 'tmp/pwa');
await mkdir(temporales, { recursive: true });
const temporal = await mkdtemp(path.join(temporales, 'galeria-'));
const capturar = process.argv.includes('--capturas');
const capturas = path.join(raiz, 'docs/capturas/T2.9');
if (capturar) await mkdir(capturas, { recursive: true });
/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
/** @type {Awaited<ReturnType<typeof crearApiAjustesPrueba>> | undefined} */
let api;
/** @type {Awaited<ReturnType<typeof servirAppPrueba>> | undefined} */
let servidor;
try {
  console.log('Compilando la galería de desarrollo en un directorio temporal.');
  assert.equal(path.dirname(temporal), temporales);
  assert.ok(path.basename(temporal).startsWith('galeria-'));
  await ejecutar(
    process.execPath,
    [
      path.join(app, 'node_modules/@angular/cli/bin/ng.js'),
      'build',
      '--configuration',
      'development',
      '--aot',
      '--delete-output-path=false',
      '--output-path',
      temporal,
    ],
    { cwd: app, maxBuffer: 4 * 1024 * 1024 },
  );
  const build = existsSync(path.join(temporal, 'index.html'))
    ? temporal
    : path.join(temporal, 'browser');
  assert.ok(existsSync(path.join(build, 'index.html')));
  api = await crearApiAjustesPrueba();
  api.estado.activa = false;
  servidor = await servirAppPrueba(api.origen, { directorio: () => build });
  const edge = path.join(
    process.env['PROGRAMFILES(X86)'] ?? '',
    'Microsoft/Edge/Application/msedge.exe',
  );
  navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  for (const colorScheme of /** @type {const} */ (['light', 'dark']))
    for (const texto of ['normal', 'grande'])
      for (const [width, height] of [
        [375, 812],
        [768, 1024],
        [1280, 800],
        [1440, 900],
      ]) {
        assert.ok(width && height);
        const contexto = await navegador.newContext({
          colorScheme,
          viewport: { width, height },
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        });
        await contexto.addInitScript(
          (valor) =>
            globalThis.localStorage.setItem('nu-preferencias', JSON.stringify({ texto: valor })),
          texto,
        );
        const pagina = await contexto.newPage();
        /** @type {string[]} */
        const errores = [];
        pagina.on('pageerror', (error) => errores.push(error.message));
        await pagina.goto(`${servidor.origen}/dev/estilos`);
        await expect(pagina.getByRole('heading', { name: 'Estilos', exact: true })).toBeVisible();
        const tabla = pagina.locator('.nu-vista-tabla');
        const lista = pagina.locator('.nu-vista-lista');
        if (width >= 992) {
          await expect(tabla).toBeVisible();
          await expect(lista).toBeHidden();
        } else {
          await expect(lista).toBeVisible();
          await expect(tabla).toBeHidden();
        }
        await pagina.getByRole('button', { name: 'Saldo', exact: true }).click();
        await expect(pagina.locator('.nu-tabla tbody th').first()).toHaveText('Tienda Ejemplo');
        await expect(lista.locator('.nombre').first()).toHaveText('Tienda Ejemplo');
        const alterno = width >= 992 ? 375 : 1280;
        await pagina.setViewportSize({ width: alterno, height });
        if (alterno >= 992) {
          await expect(tabla).toBeVisible();
          await expect(
            tabla.getByRole('columnheader', { name: 'Saldo', exact: true }),
          ).toHaveAttribute('aria-sort', 'ascending');
        } else await expect(lista).toBeVisible();
        await pagina.getByRole('button', { name: 'Saldo', exact: true }).focus();
        await pagina.keyboard.press('Enter');
        await expect(pagina.locator('.nu-tabla tbody th').first()).toHaveText('Comercial Prueba');
        await expect(lista.locator('.nombre').first()).toHaveText('Comercial Prueba');
        await pagina.setViewportSize({ width, height });
        const visible = width >= 992 ? tabla : lista;
        await visible.evaluate((e) => e.scrollIntoView({ block: 'start' }));
        if (width >= 992) {
          const filas = await tabla.locator('tbody tr').all();
          for (const fila of filas) {
            const caja = await fila.boundingBox();
            assert.ok(caja && caja.height >= 44);
          }
          assert.equal(
            await tabla
              .locator('td')
              .first()
              .evaluate((e) => globalThis.getComputedStyle(e).textAlign),
            'right',
          );
          await expect(
            tabla.getByRole('columnheader', { name: 'Saldo', exact: true }),
          ).toHaveAttribute('aria-sort', 'descending');
        }
        assert.equal(await visible.evaluate((e) => e.scrollWidth <= e.clientWidth), true);
        if (capturar && texto === 'grande')
          await pagina.screenshot({
            path: path.join(capturas, `datos-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
        if (width === 1280 && texto === 'normal' && colorScheme === 'light') {
          const delta = await tabla.evaluate((elemento) => {
            const cuerpo = elemento.querySelector('tbody');
            const contenedor = elemento.querySelector('.nu-tabla-contenedor');
            const cabecera = elemento.querySelector('thead th');
            if (!cuerpo?.firstElementChild || !contenedor || !cabecera)
              throw new Error('Falta la tabla de ejemplo.');
            for (let i = 0; i < 20; i++) cuerpo.append(cuerpo.firstElementChild.cloneNode(true));
            const antes = cabecera.getBoundingClientRect().top;
            contenedor.scrollTop = 160;
            return Math.abs(cabecera.getBoundingClientRect().top - antes);
          });
          assert.ok(delta <= 1, 'La cabecera permanece fija al desplazar filas sintéticas.');
        }
        assert.deepEqual(errores, []);
        await contexto.close();
      }
  await navegador.close();
  navegador = undefined;
  const regresion = await ejecutar(
    process.execPath,
    [path.join(raiz, 'scripts/verificar-estilos.mjs')],
    {
      cwd: raiz,
      env: { ...process.env, NUCLEO_APP_PRUEBA: servidor.origen },
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  console.log(regresion.stdout.trim());
  console.log(
    'Patrón adaptable aprobado en 16 combinaciones: misma colección/orden al cambiar de ancho, columnas ordenables, cabecera fija, importes a la derecha y filas de 44 px.',
  );
} finally {
  await navegador?.close();
  await servidor?.cerrar();
  await api?.cerrar();
  assert.equal(path.dirname(temporal), temporales);
  assert.ok(path.basename(temporal).startsWith('galeria-'));
  await rm(temporal, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
