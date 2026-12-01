import { test } from 'node:test';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { abrirCatalogo, revisarCatalogo } from './ui-catalogo-prueba.mjs';
import './storage-imagen-prueba.mjs';

test(
  'crear un producto con una foto desde el formulario compacto',
  { timeout: 150000 },
  async () => {
    const c = await abrirCatalogo(375, 812, 'light');
    try {
      const p = c.pagina;
      await expect(p.locator('ion-toast').filter({ visible: true })).toHaveCount(0, {
        timeout: 8000,
      });
      await p.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
      const f = p.locator('nu-producto-formulario').filter({ visible: true });
      await expect(f.getByRole('heading', { name: 'Datos básicos' })).toBeVisible();
      await expect(f.getByLabel('SKU', { exact: true })).not.toBeVisible();
      await expect(f.getByLabel('Stock mínimo', { exact: true })).toHaveCount(0);
      await f.getByLabel('Nombre', { exact: true }).fill('Caja de archivo sintética');
      await f.getByLabel('Precio de venta', { exact: true }).fill('120.50');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.setViewportSize({ width, height });
          await p.emulateMedia({ colorScheme: tema });
          await expect(p.locator('html')).toHaveAttribute('data-theme', tema);
          await revisarCatalogo(
            p,
            'nu-producto-formulario',
            'T-UX.13a',
            `${tema}-${width}x${height}`,
            true,
          );
        }
      await f.getByText('Más detalles', { exact: true }).click();
      await f.getByLabel('SKU', { exact: true }).fill('CAJA-001');
      await f.getByRole('switch', { name: 'Controlar inventario', exact: true }).click();
      await expect(f.getByLabel('Stock mínimo', { exact: true })).toBeVisible();
      const buffer = await sharp({
        create: { width: 420, height: 320, channels: 3, background: '#A7733E' },
      })
        .jpeg()
        .toBuffer();
      await f
        .locator('input[type=file]')
        .setInputFiles({ name: 'caja.jpg', mimeType: 'image/jpeg', buffer });
      await expect(f.getByText('Se guardará junto con los datos del producto.')).toBeVisible();
      await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
      await expect(f).toHaveCount(0);
      const card = p
        .locator('nu-productos .tarjeta-catalogo')
        .filter({ hasText: 'Caja de archivo sintética' });
      await expect(card.locator('img')).toBeVisible({ timeout: 20000 });
    } finally {
      await c.cerrar();
    }
  },
);
