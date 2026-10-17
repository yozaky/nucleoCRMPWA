import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T2.9/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
const servidor = await servirAppPrueba(api.origen);
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
/** @param {import('@playwright/test').Page} pagina @param {number} ancho */
async function comprobarMenu(pagina, ancho) {
  const escritorio = pagina.getByRole('navigation', {
    name: 'Navegación principal de escritorio',
    exact: true,
  });
  const movil = pagina.getByRole('navigation', { name: 'Navegación principal móvil', exact: true });
  if (ancho >= 992) {
    await expect(escritorio).toBeVisible();
    await expect(movil).toBeHidden();
  } else {
    await expect(movil).toBeVisible();
    await expect(escritorio).toBeHidden();
  }
}
try {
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
        api.estado.activa = false;
        const contexto = await navegador.newContext({
          colorScheme,
          viewport: { width, height },
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        });
        await contexto.addInitScript(
          (valor) =>
            globalThis.localStorage.setItem(
              'nu-preferencias',
              JSON.stringify({ texto: valor, ahorro_datos: false }),
            ),
          texto,
        );
        const pagina = await contexto.newPage();
        /** @type {string[]} */
        const errores = [];
        pagina.on('pageerror', (error) => errores.push(error.message));
        await pagina.goto(`${servidor.origen}/acceso`);
        await expect(
          pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
        ).toBeVisible();
        const correo = pagina.getByRole('textbox', { name: 'Correo electrónico', exact: true });
        await correo.fill('persona@example.invalid');
        const alterno = width >= 992 ? 375 : 1280;
        await pagina.setViewportSize({ width: alterno, height });
        await expect(correo).toHaveValue('persona@example.invalid');
        await pagina.setViewportSize({ width, height });
        if (capturar && texto === 'grande')
          await pagina.screenshot({
            path: path.join(capturas, `acceso-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
        await pagina.getByRole('link', { name: 'Crear cuenta y negocio', exact: true }).click();
        const registro = pagina.locator('nu-registro').filter({ visible: true });
        const nombre = registro.getByRole('textbox', { name: 'Tu nombre', exact: true });
        const negocio = registro.getByRole('textbox', { name: 'Nombre del negocio', exact: true });
        await nombre.fill('Persona sintética');
        const cajaNombre = await nombre.boundingBox();
        const cajaNegocio = await negocio.boundingBox();
        assert.ok(cajaNombre && cajaNegocio);
        assert.equal(
          cajaNegocio.x > cajaNombre.x + 40,
          width >= 992,
          'El registro distribuye campos por columnas solo en escritorio.',
        );
        await pagina.setViewportSize({ width: alterno, height });
        await expect(nombre).toHaveValue('Persona sintética');
        await pagina.setViewportSize({ width, height });
        api.estado.activa = true;
        await pagina.goto(`${servidor.origen}/ajustes`);
        await comprobarMenu(pagina, width);
        const ajustes = pagina.locator('nu-ajustes').filter({ visible: true });
        await expect(ajustes.getByText('ajustes@example.invalid', { exact: true })).toBeVisible();
        const cuenta = await ajustes
          .getByRole('heading', { name: 'Tu cuenta', exact: true })
          .boundingBox();
        const tema = await ajustes
          .getByRole('heading', { name: 'Tema', exact: true })
          .boundingBox();
        assert.ok(cuenta && tema);
        assert.equal(
          tema.x > cuenta.x + 40,
          width >= 992,
          'Ajustes aprovecha columnas en escritorio.',
        );
        await ajustes.getByRole('radio', { name: 'Sistema', exact: true }).focus();
        await pagina.keyboard.press('ArrowDown');
        await expect(ajustes.getByRole('radio', { name: 'Claro', exact: true })).toBeChecked();
        await pagina.keyboard.press('ArrowUp');
        await expect(ajustes.getByRole('radio', { name: 'Sistema', exact: true })).toBeChecked();
        await pagina.setViewportSize({ width: alterno, height });
        await comprobarMenu(pagina, alterno);
        await expect(
          ajustes.getByRole('radio', {
            name: texto === 'grande' ? 'Grande' : 'Normal',
            exact: true,
          }),
        ).toBeChecked();
        await pagina.setViewportSize({ width, height });
        await comprobarMenu(pagina, width);
        assert.equal(new URL(pagina.url()).pathname, '/ajustes');
        await ajustes
          .getByRole('heading', { name: 'Ajustes', exact: true })
          .scrollIntoViewIfNeeded();
        if (capturar && texto === 'grande')
          await pagina.screenshot({
            path: path.join(capturas, `ajustes-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
        await ajustes
          .getByRole('button', { name: 'Cerrar sesión', exact: true })
          .scrollIntoViewIfNeeded();
        await expect(
          ajustes.getByRole('button', { name: 'Cerrar sesión', exact: true }),
        ).toBeInViewport();
        assert.equal(
          await ajustes.locator('.ajustes').evaluate((e) => e.scrollWidth <= e.clientWidth),
          true,
        );
        await pagina.goto(`${servidor.origen}/mas`);
        await comprobarMenu(pagina, width);
        await pagina.evaluate(() =>
          globalThis.dispatchEvent(
            Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
              prompt: async () => ({ outcome: 'dismissed' }),
            }),
          ),
        );
        const mas = pagina.locator('nu-mas').filter({ visible: true });
        await expect(
          mas.getByRole('button', { name: 'Instalar Núcleo', exact: true }),
        ).toBeVisible();
        const enlace = mas.getByRole('link', { name: 'Ajustes', exact: true });
        await enlace.focus();
        await pagina.keyboard.press('Tab');
        await pagina.keyboard.press('Shift+Tab');
        assert.equal(
          await enlace.evaluate((e) => globalThis.getComputedStyle(e).outlineWidth),
          '2px',
          'El enlace enfocado por teclado debe mostrar un anillo de 2 px.',
        );
        if (capturar && texto === 'normal')
          await pagina.screenshot({
            path: path.join(capturas, `mas-${width}-${colorScheme}.png`),
            animations: 'disabled',
          });
        assert.equal(
          await mas.locator('.mas').evaluate((e) => e.scrollWidth <= e.clientWidth),
          true,
        );
        await pagina.keyboard.press('Enter');
        await expect(
          pagina
            .locator('nu-ajustes')
            .filter({ visible: true })
            .getByRole('heading', { name: 'Ajustes', exact: true }),
        ).toBeVisible();
        assert.deepEqual(errores, []);
        await contexto.close();
      }
  console.log(
    'Escritorio comprobado en 16 combinaciones: cuatro tamaños, ambos temas y escalas; acceso/registro, cuenta, menú, Más, teclado y cambio de ancho sin pérdida de datos.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await api.cerrar();
}
