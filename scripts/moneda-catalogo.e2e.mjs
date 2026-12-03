import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';

test('el catálogo y la captura de precios usan la moneda vigente', { timeout: 90000 }, async () => {
  const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
  try {
    await enEmpresa(p.cuenta.id, () =>
      cliente.query("UPDATE empresa SET moneda='EUR' WHERE id=$1", [p.cuenta.id]),
    );
    await p.pagina.goto(p.base + '/productos');
    const lista = p.pagina.locator('nu-productos').filter({ visible: true });
    await lista.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
    const f = p.pagina.locator('nu-producto-formulario').filter({ visible: true });
    await f.getByRole('button', { name: 'Ayuda sobre Precio de venta' }).click();
    await expect(f.getByText(/Importe en EUR/).first()).toBeVisible();
    await f.getByLabel('Nombre', { exact: true }).fill('Caja sintética para moneda');
    await f.getByLabel('Precio de venta', { exact: true }).fill('120.50');
    await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
    await expect(f).toHaveCount(0);
    await expect(
      lista
        .getByText(/EUR\s+120\.50/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: 15000 });
    for (const tema of /** @type {const} */ (['light', 'dark']))
      for (const [width, height] of /** @type {const} */ ([
        [375, 812],
        [768, 1024],
        [1280, 800],
      ])) {
        await p.pagina.setViewportSize({ width, height });
        await p.pagina.emulateMedia({ colorScheme: tema });
        await expect(p.pagina.locator('html')).toHaveAttribute('data-theme', tema);
        await expect(p.pagina.locator('ion-toast').filter({ visible: true })).toHaveCount(0, {
          timeout: 10000,
        });
        await revisarPago(p.pagina, 'nu-productos', 'T-NEG.2h', `${tema}-${width}x${height}`);
      }
  } finally {
    await p.cerrar();
  }
});
