import { test } from 'node:test';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { abrirCatalogo, revisarCatalogo } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import './storage-imagen-prueba.mjs';

test(
  'la galería recupera una foto privada y permite agregarla desde el fondo',
  { timeout: 150000 },
  async () => {
    const c = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const p = c.pagina;
      await productosStock(c, 8, '4.000', '2.000');
      await p.goto(c.base + '/inventario');
      await p.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(p.getByText('8 productos encontrados', { exact: true })).toBeVisible();
      await p.goto(c.base + '/productos');
      const productos = p.locator('nu-productos').filter({ visible: true });
      const galeria = productos.getByRole('list', { name: 'Galería de productos' });
      await expect(galeria.getByRole('listitem')).toHaveCount(8);
      const primerProducto = galeria.getByRole('listitem').first();
      const accion = primerProducto.getByRole('button', {
        name: 'Agregar imagen de Artículo sintético 000',
      });
      await accion.focus();
      await expect(accion).toBeFocused();
      await accion.press('Enter');
      const modal = p.locator('nu-producto-formulario').filter({ visible: true });
      await expect(
        modal.getByRole('heading', { name: 'Agregar imagen', exact: true }),
      ).toBeVisible();
      await expect(modal.getByRole('heading', { name: 'Imagen del producto' })).toBeVisible();
      const imagen = await sharp({
        create: { width: 640, height: 480, channels: 3, background: '#b45309' },
      })
        .png()
        .toBuffer();
      await modal.locator('input[type=file]').setInputFiles({
        name: 'producto-sintetico.png',
        mimeType: 'image/png',
        buffer: imagen,
      });
      await modal.getByRole('button', { name: 'Subir imagen', exact: true }).click();
      await expect(modal).toHaveCount(0);
      const miniatura = primerProducto.locator('img');
      await expect(miniatura).toBeVisible({ timeout: 20000 });
      await expect(miniatura).toHaveJSProperty('complete', true);
      await expect
        .poll(() => miniatura.evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth))
        .toBeGreaterThan(0);
      await expect(accion).toHaveCount(0);
      await expect(p.locator('ion-toast').filter({ visible: true })).toHaveCount(0, {
        timeout: 8000,
      });

      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.setViewportSize({ width, height });
          await p.emulateMedia({ colorScheme: tema });
          await expect(p.locator('html')).toHaveAttribute('data-theme', tema);
          await expect(() =>
            revisarCatalogo(p, 'nu-productos', 'T-UX.12a', `${tema}-${width}x${height}`),
          ).toPass({ timeout: 3000 });
        }
      await productos.locator('ion-segment-button[value=lista]').click();
      const tabla = productos.getByRole('table');
      await expect(tabla).toBeVisible();
      await expect(tabla.locator('tbody tr').first().locator('img')).toBeVisible();
      await expect(galeria).toHaveCount(0);

      await p.goto(c.base + '/inventario');
      const inventario = p.locator('nu-existencias').filter({ visible: true });
      const existencias = inventario.getByRole('list', { name: 'Galería de existencias' });
      const primeraExistencia = existencias.getByRole('listitem').first();
      await expect(primeraExistencia.locator('img')).toBeVisible();
      await expect(primeraExistencia).toContainText('Bajo el mínimo');
      await expect(primeraExistencia).toContainText('Mínimo: 4');
      await expect(primeraExistencia.locator('.valor-tarjeta')).toContainText('2');
      await existencias
        .getByRole('button', { name: 'Agregar imagen de Artículo sintético 001' })
        .click();
      await expect(
        modal.getByRole('heading', { name: 'Agregar imagen', exact: true }),
      ).toBeVisible();
      await modal.getByRole('button', { name: 'Cerrar formulario', exact: true }).click();
      await expect(modal).toHaveCount(0);
      await expect(
        inventario.getByText('Hay cantidades por actualizar.', { exact: false }),
      ).toHaveCount(0, {
        timeout: 20000,
      });
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.setViewportSize({ width, height });
          await p.emulateMedia({ colorScheme: tema });
          await expect(p.locator('html')).toHaveAttribute('data-theme', tema);
          await expect(() =>
            revisarCatalogo(p, 'nu-existencias', 'T-UX.12b', `${tema}-${width}x${height}`, true),
          ).toPass({ timeout: 3000 });
        }
      await inventario.locator('ion-segment-button[value=lista]').click();
      await expect(inventario.getByRole('table').locator('img')).toBeVisible();
      await inventario.locator('ion-segment-button[value=galeria]').click();
      await c.contexto.setOffline(true);
      await expect(primeraExistencia.locator('img')).toHaveCount(0);
      await expect(primeraExistencia).toContainText('Bajo el mínimo');
      await expect(existencias.getByRole('button', { name: /Agregar imagen/ })).toHaveCount(0);
      await c.contexto.setOffline(false);
      await primeraExistencia.getByRole('link', { name: 'Artículo sintético 000' }).click();
      await expect(p).toHaveURL(/\/inventario\/kardex\?/);
    } finally {
      await c.cerrar();
    }
  },
);
