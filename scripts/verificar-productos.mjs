import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { crearApiAjustesPrueba } from './fixtures-ajustes.mjs';
import { productoSintetico, cambioProductoSintetico } from './fixtures-productos.mjs';
import { servirAppPrueba } from './servidor-app-prueba.mjs';
const capturar = process.argv.includes('--capturas');
const capturas = fileURLToPath(new URL('../docs/capturas/T4.5a/', import.meta.url));
if (capturar) await mkdir(capturas, { recursive: true });
const api = await crearApiAjustesPrueba();
api.estado.permisosAdicionales.push('inventario.ver', 'costos.ver');
const productos = Array.from({ length: 125 }, (_, i) =>
  productoSintetico({
    nombre: i === 0 ? 'Café molido' : `Producto ${i}`,
    sku: `SKU-${i}`,
    codigo_barras: `00000${i}`,
    precio_venta: i % 2 ? '0.01' : '1234.50',
    activo: i % 3 !== 0,
    tipo: i % 2 ? 'servicio' : 'producto',
  }),
);
api.estado.cambiosClientes = productos.map(cambioProductoSintetico);
const servidor = await servirAppPrueba(api.origen);
const edge = path.join(
  process.env['PROGRAMFILES(X86)'] ?? '',
  'Microsoft/Edge/Application/msedge.exe',
);
const navegador = await chromium.launch({
  headless: true,
  ...(existsSync(edge) ? { channel: 'msedge' } : {}),
});
try {
  for (const colorScheme of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of /** @type {const} */ ([
      [375, 812],
      [768, 1024],
      [1280, 800],
    ])) {
      const contexto = await navegador.newContext({
        colorScheme,
        viewport: { width, height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
      });
      await contexto.addInitScript(() =>
        globalThis.localStorage.setItem('nu_guia_completada', '1'),
      );
      const pagina = await contexto.newPage();
      /** @type {string[]} */ const errores = [];
      pagina.on('pageerror', (e) => errores.push(e.message));
      await pagina.goto(`${servidor.origen}/productos`);
      const panel = pagina.locator('nu-productos').filter({ visible: true });
      await expect(panel.getByRole('status')).toHaveText('125 productos encontrados');
      await pagina.waitForLoadState('networkidle');
      await contexto.setOffline(true);
      await expect(
        panel.getByText('$1,234.50', { exact: true }).filter({ visible: true }).first(),
      ).toBeVisible();
      if (width >= 768) {
        await panel.locator('ion-segment-button[value=lista]').click();
        await expect(panel.getByRole('columnheader', { name: 'Costo', exact: true })).toBeVisible();
        const ordenar = panel.getByRole('button', { name: 'Precio', exact: true });
        await ordenar.focus();
        await pagina.keyboard.press('Enter');
        await expect(panel.locator('tbody tr').first()).toContainText('$0.01');
        await panel.getByRole('button', { name: 'Producto', exact: true }).click();
        await expect(panel.locator('tbody tr').first()).toContainText('Café molido');
      }
      if (capturar)
        await pagina.screenshot({
          path: path.join(capturas, `productos-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
      const analisis = await new AxeBuilder({ page: pagina })
        .include('nu-productos')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      assert.deepEqual(
        analisis.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({
            id: v.id,
            nodos: v.nodes.map((n) => ({ destino: n.target, detalle: n.failureSummary })),
          })),
        [],
      );
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.getByText('Página 2', { exact: true })).toBeVisible();
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.getByText('Página 3', { exact: true })).toBeVisible();
      const buscar = panel.getByRole('searchbox', { name: 'Buscar productos', exact: true });
      await buscar.fill('cafe');
      await expect(panel.getByRole('status')).toHaveText('1 producto encontrado');
      await expect(
        panel.getByText('Café molido', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await buscar.fill('SKU-124');
      await expect(panel.getByRole('status')).toHaveText('1 producto encontrado');
      await buscar.fill('00000124');
      await expect(panel.getByRole('status')).toHaveText('1 producto encontrado');
      await buscar.clear();
      await panel.locator('ion-select').filter({ hasText: 'Estado' }).click();
      await pagina.getByRole('radio', { name: 'Inactivos', exact: true }).click();
      await expect(pagina.locator('ion-popover')).toHaveCount(0);
      await expect(panel.getByRole('status')).toHaveText('42 productos encontrados');
      await buscar.fill('no existe');
      await expect(panel.getByRole('status')).toHaveText('0 productos encontrados');
      await panel.getByRole('button', { name: 'Quitar filtros', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('125 productos encontrados');
      assert.deepEqual(errores, []);
      await contexto.close();
    }
  api.estado.permisosAdicionales.splice(1);
  const reducida = await navegador.newPage();
  await reducida.addInitScript(() => globalThis.localStorage.setItem('nu_guia_completada', '1'));
  await reducida.goto(`${servidor.origen}/productos`);
  const panel = reducida.locator('nu-productos').filter({ visible: true });
  await expect(panel.getByRole('status')).toHaveText('125 productos encontrados');
  await expect(panel.getByRole('columnheader', { name: 'Costo', exact: true })).toHaveCount(0);
  await expect(panel.getByText('$12.34', { exact: true })).toHaveCount(0);
  await reducida.close();
  api.estado.cambiosClientes = [];
  const vacia = await navegador.newPage();
  await vacia.goto(`${servidor.origen}/productos`);
  await expect(
    vacia.getByText('No hay productos guardados en este dispositivo.', { exact: true }),
  ).toBeVisible();
  await vacia.close();
  api.estado.permisosAdicionales = [];
  const denegada = await navegador.newPage();
  await denegada.goto(`${servidor.origen}/productos`);
  await expect(denegada).toHaveURL(/sin-acceso\?motivo=permiso$/u);
  await denegada.close();
  console.log(
    'Productos aprobados en seis vistas: catálogo con CRM, lectura sin red, páginas, nombre/SKU/código, filtros, orden por centavos, costos, vacío, permisos y axe.',
  );
} finally {
  await navegador.close();
  await servidor.cerrar();
  await api.cerrar();
}
