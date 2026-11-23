import { expect } from '@playwright/test';
import { sembrar, nuevo } from './ui-notas-venta-local-prueba.mjs';
/** Captura real de venta y abono, ambos sin conexión.
 * @param {Awaited<ReturnType<import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export async function capturarVentaCobro(p) {
  const cliente_id = await sembrar(p);
  await p.pagina.goto(p.base + '/cobranza/pagos/nuevo');
  await expect(
    p.pagina
      .locator('nu-pago-formulario')
      .getByRole('button', { name: 'Registrar cobro', exact: true }),
  ).toBeEnabled();
  await p.pagina.waitForLoadState('networkidle');
  const f = await nuevo(p);
  await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
  const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
  await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
  const nota_id = String(new URL(p.pagina.url()).pathname.split('/').at(-1));
  await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
  await p.pagina
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Emitir nota de venta', exact: true })
    .click();
  await expect(
    d.getByRole('status').filter({ hasText: 'Emisión pendiente de enviar' }),
  ).toBeVisible();
  await d.getByRole('link', { name: 'Registrar cobro', exact: true }).click();
  const pago = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
  await expect(
    pago.getByRole('textbox', { name: 'Abono a Borrador local', exact: true }),
  ).toBeVisible();
  await pago.getByRole('textbox', { name: 'Monto del cobro', exact: true }).fill('56.60');
  await pago.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
  await pago.getByRole('button', { name: 'Guardar cobro sin conexión', exact: true }).click();
  const recibo = p.pagina.locator('nu-pago').filter({ visible: true });
  await expect(recibo.getByRole('heading', { name: 'Recibo local', exact: true })).toBeVisible();
  const pago_id = String(new URL(p.pagina.url()).pathname.split('/').at(-1));
  return { cliente_id, nota_id, pago_id };
}
