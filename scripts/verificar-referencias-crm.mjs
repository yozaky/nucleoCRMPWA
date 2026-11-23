import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';

const capturar = process.argv.includes('--capturas');
const cobros = process.argv.includes('--cobros');
const destino = path.join(
  RAIZ_REPOSITORIO,
  cobros ? 'docs/capturas/T-UX.7a4b2a/referencias' : 'docs/capturas/T-UX.6b',
);
if (capturar) await mkdir(destino, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.permisosAdicionales.push('plan.administrar', 'crm.oportunidades');
api.estado.capacidadesAdicionales.push('crm_avanzado');
if (cobros) {
  api.estado.permisosAdicionales.push('cobranza.cobrar');
  api.estado.capacidadesAdicionales.push('ventas');
}
const servidor = await servirAppPrueba(api.origen);
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
/** @type {string[]} */
const errores = [];
try {
  for (const tema of ['claro', 'oscuro']) {
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        viewport: { width, height },
        colorScheme: tema === 'oscuro' ? 'dark' : 'light',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await contexto.addInitScript(() =>
        globalThis.localStorage.setItem('nu_guia_completada', '1'),
      );
      const pagina = await contexto.newPage();
      pagina.on('pageerror', (error) => errores.push(error.message));
      for (const pantalla of [
        {
          ruta: '/inicio',
          selector: 'nu-inicio',
          texto: cobros ? 'Registrar cobro' : 'Da seguimiento a tus posibles ventas.',
          nombre: 'inicio',
        },
        {
          ruta: '/ajustes/plan',
          selector: 'nu-plan',
          texto: cobros ? 'Ventas y cobros' : 'Posibles ventas y tareas',
          nombre: 'plan',
        },
        {
          ruta: '/oportunidades',
          selector: 'nu-oportunidades',
          texto:
            'Personas o negocios que podrían comprarte. Aquí les das seguimiento hasta cerrar la venta.',
          nombre: 'posibles-ventas',
        },
      ]) {
        await pagina.goto(`${servidor.origen}${pantalla.ruta}`, { waitUntil: 'networkidle' });
        const contenido = pagina.locator(pantalla.selector);
        const texto = contenido.getByText(pantalla.texto, { exact: true });
        await expect(texto).toBeVisible();
        await expect(pagina).toHaveURL(`${servidor.origen}${pantalla.ruta}`);
        if (pantalla.nombre === 'posibles-ventas')
          await expect(pagina).toHaveTitle('Posibles ventas | Núcleo');
        await texto.scrollIntoViewIfNeeded();
        const analisis = await new AxeBuilder({ page: pagina })
          .include(pantalla.selector)
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        assert.deepEqual(
          analisis.violations
            .filter((v) => v.impact === 'critical' || v.impact === 'serious')
            .map((v) => ({ id: v.id, elementos: v.nodes.map((n) => n.target) })),
          [],
          `${pantalla.nombre}, ${tema}, ${width}px.`,
        );
        if (capturar)
          await pagina.screenshot({
            path: path.join(destino, `${tema}-${width}x${height}-${pantalla.nombre}.png`),
          });
      }
      await contexto.close();
    }
  }
  assert.deepEqual(errores, []);
  console.log(
    'Referencias CRM comprobadas en producción: Inicio, plan y título, en seis tamaños y temas.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
