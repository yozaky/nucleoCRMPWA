import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const produccion = process.argv.includes('--produccion');
const capturasTexto = process.argv.includes('--capturas-texto');
const www = path.join(raiz, 'apps', 'app', 'www');
const caddy = await readFile(path.join(raiz, 'infra', 'Caddyfile'), 'utf8');
const csp = caddy.match(/header Content-Security-Policy "([^"]+)"/)?.[1];
assert.ok(csp);
const tipos = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.woff2', 'font/woff2'],
]);
// Servidor efímero solo de pruebas, ligado a loopback y al build local.
const servidor = produccion
  ? createServer(async (peticion, respuesta) => {
      try {
        const ruta = decodeURIComponent(new URL(peticion.url ?? '/', 'http://localhost').pathname);
        let archivo = path.resolve(www, `.${ruta}`);
        const relativa = path.relative(www, archivo);
        if (relativa.startsWith('..') || path.isAbsolute(relativa)) {
          respuesta.writeHead(400).end();
          return;
        }
        if (!path.extname(archivo) || (await stat(archivo)).isDirectory())
          archivo = path.join(www, 'index.html');
        const contenido = await readFile(archivo);
        respuesta.writeHead(200, {
          'Content-Type': tipos.get(path.extname(archivo)) ?? 'application/octet-stream',
          'Content-Security-Policy': csp,
          'Cache-Control': 'no-store',
        });
        respuesta.end(contenido);
      } catch {
        respuesta.writeHead(404).end();
      }
    })
  : undefined;
let origen = 'http://localhost:8100';
if (servidor) {
  await new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  const direccion = servidor.address();
  assert.ok(direccion && typeof direccion !== 'string');
  origen = `http://127.0.0.1:${direccion.port}`;
}
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
/** @type {import('@playwright/test').Browser | undefined} */
let navegador;
/** @type {string[]} */
const errores = [];

/** @param {import('@playwright/test').Page} pagina @param {boolean} oscuro */
async function comprobar(pagina, oscuro) {
  await pagina.waitForFunction(
    (esperado) =>
      globalThis.document.documentElement.classList.contains('ion-palette-dark') === esperado,
    oscuro,
  );
  const tema = await pagina.evaluate(() => {
    const documento = globalThis.document;
    const raiz = documento.documentElement;
    return {
      esquema: raiz.style.colorScheme,
      meta: documento.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      fondo: globalThis.getComputedStyle(raiz).getPropertyValue('--nu-bg').trim(),
    };
  });
  assert.equal(tema.esquema, oscuro ? 'dark' : 'light');
  assert.ok(tema.fondo, 'La hoja de tokens debe estar cargada.');
  assert.equal(tema.meta, tema.fondo, 'theme-color debe seguir el fondo efectivo.');
}

try {
  navegador = await chromium.launch({
    headless: true,
    ...(existsSync(edge) ? { channel: 'msedge' } : {}),
  });
  if (produccion) {
    const galeria = await navegador.newPage();
    for (const ruta of [
      '/dev/estilos',
      '/dev/http',
      '/dev/navegacion/ajustes',
      '/dev/navegacion-basica/clientes',
      '/ajustes',
    ]) {
      await galeria.goto(`${origen}${ruta}`, { waitUntil: 'networkidle' });
      await expect(
        galeria.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      assert.equal(
        new URL(galeria.url()).pathname,
        '/acceso',
        'Producción no permite vistas de desarrollo ni Ajustes sin sesión.',
      );
    }
    for (const archivo of await readdir(www)) {
      if (!archivo.endsWith('.js')) continue;
      const contenido = await readFile(path.join(www, archivo), 'utf8');
      assert.doesNotMatch(
        contenido,
        /diseno@example\.invalid|Vista de diseño\. Datos de ejemplo\.|Estilos de Núcleo|Vista de desarrollo para comprobar el cliente HTTP/,
        'El build no debe incluir las vistas ni la sesión sintética de desarrollo.',
      );
    }
    await galeria.close();
  }
  for (const sistemaOscuro of [false, true]) {
    for (const preferencia of [null, 'sistema', 'claro', 'oscuro', 'valor-invalido']) {
      const contexto = await navegador.newContext({
        colorScheme: sistemaOscuro ? 'dark' : 'light',
      });
      await contexto.addInitScript((valor) => {
        if (valor !== null) globalThis.localStorage.setItem('nu-tema', valor);
      }, preferencia);
      const pagina = await contexto.newPage();
      pagina.on('pageerror', (e) => errores.push(e.message));
      pagina.on('console', (mensaje) => {
        if (mensaje.type() === 'error' && /Content Security Policy/i.test(mensaje.text()))
          errores.push(mensaje.text());
      });
      await pagina.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
      const oscuro = preferencia === 'oscuro' || (preferencia !== 'claro' && sistemaOscuro);
      await comprobar(pagina, oscuro);
      await pagina.emulateMedia({ colorScheme: sistemaOscuro ? 'light' : 'dark' });
      const nuevoOscuro = preferencia === 'oscuro' || (preferencia !== 'claro' && !sistemaOscuro);
      await comprobar(pagina, nuevoOscuro);
      await contexto.close();
    }
  }

  const contexto = await navegador.newContext({ colorScheme: 'light' });
  const pagina = await contexto.newPage();
  await pagina.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
  const otra = await contexto.newPage();
  await otra.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
  await otra.evaluate(() => globalThis.localStorage.setItem('nu-tema', 'oscuro'));
  await comprobar(pagina, true);
  await otra.evaluate(() => globalThis.localStorage.removeItem('nu-tema'));
  await comprobar(pagina, false);
  await contexto.close();

  // Sin módulos de Angular: el script inicial debe aplicar todo por sí mismo.
  for (const preferencia of ['sistema', 'claro', 'oscuro']) {
    const inicial = await navegador.newContext({ colorScheme: 'dark' });
    await inicial.addInitScript(
      (valor) => globalThis.localStorage.setItem('nu-tema', valor),
      preferencia,
    );
    await inicial.route('**/*', (ruta) =>
      ruta.request().resourceType() === 'script' ? ruta.abort() : ruta.continue(),
    );
    const primera = await inicial.newPage();
    await primera.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
    await comprobar(primera, preferencia !== 'claro');
    await inicial.close();
  }

  if (capturasTexto) {
    const destino = path.join(raiz, 'docs/capturas/T2.8a');
    await mkdir(destino, { recursive: true });
    for (const colorScheme of /** @type {const} */ (['light', 'dark']))
      for (const [width, height] of [
        [375, 812],
        [768, 1024],
        [1280, 800],
      ]) {
        assert.ok(width && height);
        const grande = await navegador.newContext({
          colorScheme,
          viewport: { width, height },
          serviceWorkers: 'block',
        });
        await grande.route('**/api/v1/auth/refresh', (ruta) =>
          ruta.fulfill({
            status: 401,
            json: { status: 401, code: 'NO_AUTENTICADO', detail: 'Inicia sesión para continuar.' },
          }),
        );
        await grande.addInitScript(() =>
          globalThis.localStorage.setItem(
            'nu-preferencias',
            '{"texto":"grande","ahorro_datos":true}',
          ),
        );
        const vista = await grande.newPage();
        await vista.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
        await expect(
          vista.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
        ).toBeVisible();
        assert.equal(
          await vista.evaluate(
            () => globalThis.getComputedStyle(globalThis.document.documentElement).fontSize,
          ),
          '18.4px',
        );
        await vista.screenshot({
          path: path.join(destino, `texto-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
        await grande.close();
      }
  }
  for (const texto of ['normal', 'grande']) {
    const inicial = await navegador.newContext({ serviceWorkers: 'block' });
    await inicial.addInitScript(
      (valor) =>
        globalThis.localStorage.setItem('nu-preferencias', JSON.stringify({ texto: valor })),
      texto,
    );
    await inicial.route('**/*', (ruta) =>
      ruta.request().resourceType() === 'script' ? ruta.abort() : ruta.continue(),
    );
    const vista = await inicial.newPage();
    await vista.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
    assert.equal(
      await vista.evaluate(
        () => globalThis.getComputedStyle(globalThis.document.documentElement).fontSize,
      ),
      texto === 'grande' ? '18.4px' : '16px',
    );
    await inicial.close();
  }

  const sinAlmacen = await navegador.newContext({ colorScheme: 'dark' });
  await sinAlmacen.addInitScript(() => {
    Object.defineProperty(Storage.prototype, 'getItem', {
      value() {
        throw new Error('Almacenamiento bloqueado para la prueba.');
      },
    });
  });
  const bloqueada = await sinAlmacen.newPage();
  bloqueada.on('pageerror', (e) => errores.push(e.message));
  await bloqueada.goto(`${origen}/acceso`, { waitUntil: 'networkidle' });
  await comprobar(bloqueada, true);
  await sinAlmacen.close();

  // Sin acceso HTTP todavía, el selector se prueba en la vista aislada de desarrollo.
  // Producción comprueba el arranque real con CSP y la protección de Ajustes sin sesión.
  if (!produccion) {
    const ajustes = await navegador.newContext({ colorScheme: 'light' });
    const selector = await ajustes.newPage();
    selector.on('pageerror', (e) => errores.push(e.message));
    await selector.goto(`${origen}/dev/navegacion/ajustes`, { waitUntil: 'networkidle' });
    await expect(selector.getByRole('radio', { name: 'Sistema', exact: true })).toBeChecked();
    for (const [valor, etiqueta] of [
      ['oscuro', 'Oscuro'],
      ['claro', 'Claro'],
      ['sistema', 'Sistema'],
    ]) {
      assert.ok(valor && etiqueta);
      const opcion = selector.getByRole('radio', { name: etiqueta, exact: true });
      await opcion.click();
      await expect(opcion).toBeChecked();
      assert.equal(
        await selector.evaluate(() => globalThis.localStorage.getItem('nu-tema')),
        valor,
      );
      await comprobar(selector, valor === 'oscuro');
      await selector.reload({ waitUntil: 'networkidle' });
      await expect(opcion).toBeChecked();
      await comprobar(selector, valor === 'oscuro');
    }
    await selector.emulateMedia({ colorScheme: 'dark' });
    await comprobar(selector, true);
    await selector.getByRole('radio', { name: 'Sistema', exact: true }).focus();
    await selector.keyboard.press('ArrowDown');
    await expect(selector.getByRole('radio', { name: 'Claro', exact: true })).toBeChecked();
    await comprobar(selector, false);
    await ajustes.close();

    const sinGuardado = await navegador.newContext({ colorScheme: 'light' });
    await sinGuardado.addInitScript(() => {
      Object.defineProperty(Storage.prototype, 'setItem', {
        value() {
          throw new Error('Escritura bloqueada para la prueba.');
        },
      });
    });
    const temporal = await sinGuardado.newPage();
    temporal.on('pageerror', (e) => errores.push(e.message));
    await temporal.goto(`${origen}/dev/navegacion/ajustes`, { waitUntil: 'networkidle' });
    await temporal.getByRole('radio', { name: 'Oscuro', exact: true }).click();
    await comprobar(temporal, true);
    await expect(
      temporal.getByRole('status').filter({ hasText: 'No se pudo guardar el tema' }),
    ).toBeVisible();
    await temporal.reload({ waitUntil: 'networkidle' });
    await expect(temporal.getByRole('radio', { name: 'Sistema', exact: true })).toBeChecked();
    await comprobar(temporal, false);
    await sinGuardado.close();
  }
  assert.deepEqual(errores, [], 'El tema no debe producir errores JS ni bloqueos de CSP.');
  console.log(
    `Tema comprobado: preferencias, sistema, pestañas, arranque sin Angular y lectura bloqueada; ${produccion ? 'build con CSP, rutas privadas y exclusión de ejemplos' : 'selector con recarga/teclado y escritura bloqueada'}.`,
  );
} finally {
  await navegador?.close();
  if (servidor)
    await new Promise((resolve, reject) =>
      servidor.close((error) => (error ? reject(error) : resolve(undefined))),
    );
}
