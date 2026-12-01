import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturarSync = process.argv.includes('--capturas-sync');
const capturarVersion = process.argv.includes('--capturas-version');
const capturar = capturarSync || process.argv.includes('--capturas');
const capturas = fileURLToPath(
  new URL(`../docs/capturas/${capturarSync ? 'T3.3c3b2' : 'T-UX.2c1/ajustes'}/`, import.meta.url),
);
if (capturar) await mkdir(capturas, { recursive: true });
const capturasVersion = fileURLToPath(new URL('../docs/capturas/T9.8/', import.meta.url));
if (capturarVersion) await mkdir(capturasVersion, { recursive: true });
const { version } = JSON.parse(
  await readFile(new URL('../apps/app/package.json', import.meta.url), 'utf8'),
);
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
      api.estado.activa = true;
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      const pagina = await contexto.newPage();
      await pagina.addInitScript(() => globalThis.localStorage.setItem('nu_guia_completada', '1'));
      /** @type {string[]} */
      const errores = [];
      pagina.on('pageerror', (error) => errores.push(error.message));
      await pagina.goto(`${servidor.origen}/ajustes`);
      const pantalla = pagina.locator('nu-ajustes').filter({ visible: true });
      await expect(pantalla.getByRole('heading', { name: 'Ajustes', exact: true })).toBeVisible();
      await expect(pantalla.getByText('ajustes@example.invalid', { exact: true })).toBeVisible();
      const ayuda = pantalla.getByRole('region', { name: 'Ayuda' });
      await expect(
        ayuda.getByRole('listitem').filter({ hasText: 'Versión de la app' }),
      ).toContainText(`Versión de la app ${version}`);
      await expect(
        ayuda.getByText(/^Revisión (?:[a-f0-9]{7,12}|sin identificar)$/iu),
      ).toBeAttached();
      await expect(ayuda.getByRole('paragraph').last()).toContainText(/\d{2}:\d{2}:\d{2}\s*UTC/u);
      if (capturar && !capturarSync)
        await pagina.screenshot({
          path: path.join(capturas, `cuenta-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      if (capturarVersion) {
        const cerrarAviso = pagina.locator('ion-toast').getByRole('button', { name: 'Cerrar' });
        if (await cerrarAviso.isVisible()) await cerrarAviso.click();
        await ayuda.scrollIntoViewIfNeeded();
        await pagina.screenshot({
          path: path.join(capturasVersion, `${width}x${height}-${colorScheme}.png`),
          animations: 'disabled',
        });
      }
      const grande = pantalla.getByRole('radio', { name: 'Grande', exact: true });
      await pantalla.getByRole('radio', { name: 'Normal', exact: true }).focus();
      await pagina.keyboard.press('ArrowDown');
      await expect(grande).toBeChecked();
      assert.equal(
        await pagina.evaluate(
          () => globalThis.getComputedStyle(globalThis.document.documentElement).fontSize,
        ),
        '18.4px',
      );
      const ahorro = pantalla.getByRole('switch', { name: 'Modo ahorro de datos', exact: true });
      await ahorro.focus();
      await pagina.keyboard.press('Space');
      await expect(ahorro).toBeChecked();
      await pagina.reload();
      await expect(grande).toBeChecked();
      await expect(ahorro).toBeChecked();
      await pagina.waitForFunction(() => {
        const uso = JSON.parse(globalThis.localStorage.getItem('nu-uso-datos') ?? 'null');
        return uso?.bytes > 0 && Object.keys(uso).length === 2;
      });
      await expect(pantalla.getByText(/^Datos registrados ·/)).toBeVisible();
      await expect(
        pantalla.getByText('Registro aproximado de descargas y cambios enviados al sincronizar.', {
          exact: false,
        }),
      ).toBeVisible();
      await ahorro.scrollIntoViewIfNeeded();
      await ahorro.focus();
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `datos-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      assert.equal(
        await pantalla.evaluate((elemento) => elemento.scrollWidth <= elemento.clientWidth),
        true,
      );
      const otra = await contexto.newPage();
      await otra.goto(`${servidor.origen}/ajustes`);
      const normal = otra
        .locator('nu-ajustes')
        .filter({ visible: true })
        .getByRole('radio', { name: 'Normal', exact: true });
      await normal.click();
      await expect(pantalla.getByRole('radio', { name: 'Normal', exact: true })).toBeChecked();
      assert.equal(
        await pagina.evaluate(
          () => globalThis.getComputedStyle(globalThis.document.documentElement).fontSize,
        ),
        '16px',
      );
      await otra.close();
      api.estado.fallarDocumento = true;
      await pantalla.getByRole('link', { name: 'Aviso de privacidad', exact: true }).click();
      const documento = pagina.locator('nu-documentos-ajustes').filter({ visible: true });
      await expect(documento.getByRole('alert')).toBeVisible();
      await documento
        .getByRole('button', { name: 'Volver a cargar documento', exact: true })
        .click();
      await expect(
        documento.getByRole('heading', { name: 'Aviso integral', exact: true }),
      ).toBeVisible();
      await expect(
        documento.getByText('<script>texto seguro</script>', { exact: false }),
      ).toBeVisible();
      if (capturar && !capturarSync)
        await pagina.screenshot({
          path: path.join(capturas, `privacidad-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      await documento.getByRole('link', { name: 'Volver a Ajustes', exact: true }).click();
      await pantalla.getByRole('link', { name: 'Términos y encargo', exact: true }).click();
      await expect(
        documento.getByRole('heading', { name: 'Encargo de tratamiento de datos', exact: true }),
      ).toBeVisible();
      await documento.getByRole('link', { name: 'Volver a Ajustes', exact: true }).click();
      await pantalla.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
      await expect(
        pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  console.log(
    'Ajustes comprobados en seis vistas: perfil, texto, ahorro, persistencia/pestañas, contador real del navegador, privacidad con reintento y cierre. API sintético.',
  );
} finally {
  await navegador?.close();
  await servidor.cerrar();
  await api.cerrar();
}
