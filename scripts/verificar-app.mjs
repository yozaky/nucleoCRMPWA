import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';

const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
const rutas = [
  ['/acceso', 'Iniciar sesión'],
  ['/clientes', 'Iniciar sesión'],
  ['/ventas', 'Iniciar sesión'],
  ['/inventario', 'Iniciar sesión'],
  ['/inicio', 'Iniciar sesión'],
  ['/ajustes', 'Iniciar sesión'],
  ['/cobranza', 'Iniciar sesión'],
  ['/mas', 'Iniciar sesión'],
  ['/sin-acceso', 'Iniciar sesión'],
  ['/dev/navegacion/clientes', 'Clientes'],
  ['/dev/navegacion/ventas', 'Ventas'],
  ['/dev/navegacion/cobranza', 'Cobranza'],
  ['/dev/navegacion/inventario', 'Inventario'],
  ['/dev/navegacion/inicio', 'Inicio'],
  ['/dev/navegacion/ajustes', 'Ajustes'],
  ['/dev/navegacion/mas', 'Más'],
  ['/', 'Iniciar sesión'],
  ['/ruta-inexistente', 'Iniciar sesión'],
];
/** @type {string[]} */
const errores = [];
/** @type {string[]} */
const fondos = [];
const iphone = devices['iPhone 13'];
assert.ok(iphone);
try {
  for (const colorScheme of ['light', 'dark']) {
    const pagina = await navegador.newPage({
      viewport: { width: 375, height: 812 },
      colorScheme: colorScheme === 'dark' ? 'dark' : 'light',
      reducedMotion: 'reduce',
      userAgent: iphone.userAgent,
    });
    pagina.on('pageerror', (error) => errores.push(error.message));
    for (const [ruta, titulo] of rutas) {
      assert.ok(ruta && titulo);
      await pagina.goto(`http://localhost:8100${ruta}`, { waitUntil: 'networkidle' });
      await pagina.getByRole('heading', { level: 1, name: titulo, exact: true }).waitFor();
      assert.equal(await pagina.title(), `${titulo} | Núcleo`);
      assert.equal(await pagina.locator('html').getAttribute('lang'), 'es-MX');
      assert.equal(
        await pagina.getByRole('main').count(),
        1,
        'Cada página debe tener una sola región principal.',
      );
      assert.ok(
        await pagina.locator('ion-app').evaluate((elemento) => elemento.classList.contains('md')),
      );
      const estilo = await pagina.evaluate(() => {
        const documento = globalThis.document;
        const raiz = globalThis.getComputedStyle(documento.documentElement);
        const cuerpo = globalThis.getComputedStyle(documento.body);
        const titulo = documento.querySelector('h1');
        const fondo = documento
          .querySelector('ion-content')
          ?.shadowRoot?.querySelector('[part="background"]');
        if (!titulo || !fondo) throw new Error('Falta el contenido de la página.');
        const encabezado = globalThis.getComputedStyle(titulo);
        const normalizar = (/** @type {string} */ nombre) => {
          const muestra = documento.createElement('span');
          muestra.style.color = raiz.getPropertyValue(nombre);
          documento.body.append(muestra);
          const color = globalThis.getComputedStyle(muestra).color;
          muestra.remove();
          return color;
        };
        return {
          fondo: globalThis.getComputedStyle(fondo).backgroundColor,
          esperadoFondo: normalizar('--nu-bg'),
          texto: encabezado.color,
          esperadoTexto: normalizar('--nu-text'),
          ionicFondo: raiz.getPropertyValue('--ion-background-color').trim(),
          tokenFondo: raiz.getPropertyValue('--nu-bg').trim(),
          fuente: encabezado.fontSize,
          interlineado: encabezado.lineHeight,
          peso: encabezado.fontWeight,
          margen: encabezado.marginTop,
          izquierda: titulo.getBoundingClientRect().left,
          cuerpoInterlineado: cuerpo.lineHeight,
          movimiento: raiz.getPropertyValue('--nu-motion-duration').trim(),
        };
      });
      assert.equal(estilo.fondo, estilo.esperadoFondo, 'Ionic debe usar el fondo del tema.');
      assert.equal(estilo.texto, estilo.esperadoTexto, 'Tailwind debe usar el texto del tema.');
      assert.equal(estilo.ionicFondo, estilo.tokenFondo);
      assert.equal(estilo.fuente, '30px');
      assert.equal(estilo.interlineado, '37.5px');
      assert.equal(estilo.peso, '600');
      assert.equal(estilo.margen, '0px');
      assert.equal(estilo.izquierda, 24);
      assert.equal(estilo.cuerpoInterlineado, '23.2px');
      assert.equal(
        estilo.movimiento,
        '0ms',
        'Se debe respetar la preferencia de movimiento reducido.',
      );
      if (ruta === '/acceso') fondos.push(estilo.fondo);
    }
    await pagina.close();
  }
  assert.deepEqual(errores, [], 'Las rutas no deben producir errores JavaScript.');
  assert.equal(new Set(fondos).size, 2, 'Los temas deben aplicar fondos distintos.');
  console.log(
    `${rutas.length} rutas comprobadas en ambos esquemas de color; sesión requerida, títulos, idioma y modo md correctos.`,
  );
} finally {
  await navegador.close();
}
