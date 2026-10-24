import { expect } from '@playwright/test';

export { sembrar, revisar } from './ui-cotizaciones-prueba.mjs';

/** @param {Awaited<ReturnType<typeof import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export async function nuevo(p) {
  await p.pagina.goto(p.base + '/ventas/notas-venta');
  await p.pagina.waitForLoadState('networkidle');
  await p.pagina.getByRole('link', { name: 'Nueva nota de venta', exact: true }).click();
  const f = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
  await expect(
    p.pagina.locator('ion-select-option').filter({ hasText: 'Papelería sintética' }),
  ).toHaveCount(1);
  await p.pagina.waitForLoadState('networkidle');
  await expect(f.getByText('PDF disponible sin conexión.', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await p.contexto.setOffline(true);
  await f.locator('ion-select[formControlName="cliente_id"]').click();
  await p.pagina.getByRole('radio', { name: 'Papelería sintética', exact: true }).click();
  await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
  await f.getByRole('button', { name: 'Buscar producto', exact: true }).click();
  await p.pagina.locator('ion-modal ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(p.pagina.locator('ion-modal')).not.toBeVisible();
  await f.getByLabel('Cantidad', { exact: true }).fill('1.500');
  await f.getByLabel('Descuento (%)', { exact: true }).fill('10');
  await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('Entrega en tres días.');
  return f;
}
