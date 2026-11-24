import { expect } from '@playwright/test';

export { sembrar, revisar } from './ui-cotizaciones-prueba.mjs';

/** @param {Awaited<ReturnType<typeof import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export async function nuevo(p) {
  await p.pagina.goto(p.base + '/ventas/notas-venta');
  await p.pagina.waitForLoadState('networkidle');
  await p.pagina.getByRole('link', { name: 'Nueva nota de venta', exact: true }).click();
  const f = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
  await expect(f.getByRole('searchbox', { name: 'Cliente', exact: true })).toBeVisible();
  await p.pagina.waitForLoadState('networkidle');
  await expect(f.getByText('PDF disponible sin conexión.', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await p.contexto.setOffline(true);
  await f.getByRole('searchbox', { name: 'Cliente', exact: true }).fill('Papelería sintética');
  const cliente = f.getByRole('option', { name: 'Papelería sintética', exact: true });
  await expect(cliente).toHaveCount(1);
  await cliente.click();
  await expect(f.getByRole('listbox', { name: 'Clientes encontrados', exact: true })).toHaveCount(
    0,
  );
  await f.getByRole('button', { name: '+ Agregar producto', exact: true }).click();
  const productos = p.pagina.locator('ion-modal').filter({
    has: p.pagina.getByText('Elegir producto', { exact: true }),
  });
  await expect(productos).toBeVisible();
  await productos.locator('ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(productos).not.toBeVisible();
  await f.getByLabel('Cantidad', { exact: true }).fill('1.500');
  await f.getByLabel('Descuento (%)', { exact: true }).fill('10');
  await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('Entrega en tres días.');
  return f;
}
