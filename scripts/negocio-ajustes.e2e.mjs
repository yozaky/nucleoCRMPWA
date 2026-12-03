import { test } from 'node:test';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import './storage-imagen-prueba.mjs';

test('edita los datos y el logo solo en el negocio activo', { timeout: 120000 }, async () => {
  const p = await abrirCatalogo(375, 812, 'light');
  try {
    await p.pagina.goto(p.base + '/ajustes');
    await p.pagina.getByRole('link', { name: 'Datos y logo del negocio' }).click();
    const f = p.pagina.locator('nu-negocio-ajustes').filter({ visible: true });
    const nombre = f.getByLabel('Nombre comercial', { exact: true });
    await nombre.fill('Papelería sintética');
    await f.getByLabel('Correo del negocio', { exact: true }).fill('contacto@example.test');
    await f.getByRole('button', { name: 'Guardar datos', exact: true }).click();
    await expect(f.getByText('Datos guardados.', { exact: true })).toBeVisible();
    await expect(f.getByRole('button', { name: 'Elegir archivo', exact: true })).toBeVisible();
    const imagen = await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#1b4965' },
    })
      .png()
      .toBuffer();
    await f
      .locator('input[type=file]')
      .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: imagen });
    await f.getByRole('button', { name: 'Guardar logo', exact: true }).click();
    await expect(f.getByRole('img', { name: 'Logo de Papelería sintética' })).toBeVisible();
    await expect(f.getByRole('button', { name: 'Guardar logo', exact: true })).toBeDisabled();
    await p.pagina.reload();
    await expect(nombre).toHaveValue('Papelería sintética');
    await expect(f.getByRole('img', { name: 'Logo de Papelería sintética' })).toBeVisible();
    for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
      for (const [width, height] of /** @type {const} */ ([
        [375, 812],
        [768, 1024],
        [1280, 800],
      ])) {
        await p.pagina.emulateMedia({ colorScheme });
        await p.pagina.setViewportSize({ width, height });
        await revisarPago(
          p.pagina,
          'nu-negocio-ajustes',
          'T-NEG.4a/negocio',
          `${colorScheme}-${width}x${height}`,
        );
      }
    }
    await f.getByRole('button', { name: 'Quitar logo', exact: true }).click();
    await p.pagina
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Quitar logo', exact: true })
      .click();
    await expect(f.getByText('El negocio aún no tiene logo.')).toBeVisible();
    const segundo = await abrirCatalogo(375, 812, 'light', 'vendedor', 'inicio');
    try {
      await segundo.pagina.goto(segundo.base + '/ajustes/negocio');
      const otro = segundo.pagina.locator('nu-negocio-ajustes');
      await expect(otro.getByText('El negocio aún no tiene logo.')).toBeVisible();
      await expect(otro.getByLabel('Nombre comercial', { exact: true })).not.toHaveValue(
        'Papelería sintética',
      );
      await expect(otro.getByRole('button', { name: 'Guardar datos' })).toHaveCount(0);
    } finally {
      await segundo.cerrar();
    }
  } finally {
    await p.cerrar();
  }
});
