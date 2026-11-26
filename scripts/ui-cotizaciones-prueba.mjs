import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
/** @param {Awaited<ReturnType<typeof import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p */
export async function sembrar(p) {
  return enEmpresa(p.cuenta.id, async () => {
    const c = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    await cliente.query(
      "INSERT INTO producto(empresa_id,tipo,nombre,unidad_id,impuesto_id,precio_venta,precio_incluye_iva,controla_inventario,sku) SELECT $1,'producto','Cuaderno sintético',u.id,i.id,100,false,true,'SINT-01' FROM unidad_medida u CROSS JOIN impuesto i WHERE i.empresa_id IS NULL AND i.clave='iva_16' ORDER BY u.id LIMIT 1",
      [p.cuenta.id],
    );
    return /** @type {string} */ (c.rows[0].id);
  });
}
/** @param {import('@playwright/test').Page} pagina @param {string} selector @param {string|null} captura @param {string} tarea */
export async function revisar(pagina, selector, captura = null, tarea = 'T6.5m') {
  const panel = pagina.locator(selector).filter({ visible: true });
  await panel.evaluate(async (el) => {
    const contenido = el.closest('ion-content') ?? el.querySelector('ion-content');
    if (contenido) {
      const scroll =
        await /** @type {HTMLElement & {getScrollElement:()=>Promise<HTMLElement>}} */ (
          contenido
        ).getScrollElement();
      const top = el.closest('ion-content')
        ? el.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop
        : 0;
      scroll.scrollTop = top;
    }
    globalThis.window.scrollTo(0, 0);
  });
  const analisis = await new AxeBuilder({ page: pagina })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  assert.deepEqual(
    analisis.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({ id: v.id, nodos: v.nodes.map((n) => n.failureSummary) })),
    [],
  );
  assert.equal(
    await pagina.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    ),
    false,
  );
  if (captura && process.argv.includes('--capturas')) {
    const destino = path.join(RAIZ_REPOSITORIO, 'docs/capturas/' + tarea);
    await mkdir(destino, { recursive: true });
    await pagina.screenshot({ path: path.join(destino, captura + '.png'), animations: 'disabled' });
  }
}
/** @param {Awaited<ReturnType<typeof import('./ui-catalogo-prueba.mjs').abrirCatalogo>>} p @param {boolean} enModal */
export async function nuevo(p, enModal = false) {
  await p.pagina.goto(`${p.base}/ventas/cotizaciones`);
  await expect(p.pagina.getByRole('heading', { name: 'Cotizaciones', exact: true })).toBeVisible();
  if (enModal) {
    await p.pagina.getByRole('button', { name: 'Nueva cotización', exact: true }).click();
  } else {
    await p.pagina.goto(p.base + '/ventas/cotizaciones/nueva');
  }
  await expect(
    p.pagina.getByRole('heading', { name: 'Nueva cotización', exact: true }),
  ).toBeVisible();
  await expect(
    p.pagina.locator('ion-select-option').filter({ hasText: 'Papelería sintética' }),
  ).toHaveCount(1);
  await p.pagina.locator('ion-select[formControlName="cliente_id"]').click();
  await p.pagina.getByRole('radio', { name: 'Papelería sintética', exact: true }).click();
  await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
  await p.pagina.getByRole('button', { name: 'Buscar producto', exact: true }).click();
  await expect(
    p.pagina.locator('ion-modal').getByText('Elegir producto', { exact: true }),
  ).toBeVisible();
  await p.pagina.locator('ion-modal ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(p.pagina.getByText('Elegir producto', { exact: true })).not.toBeVisible();
  const formulario = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
  await formulario.getByLabel('Cantidad', { exact: true }).fill('1.500');
  await formulario.getByLabel('Descuento (%)', { exact: true }).fill('10');
  await formulario
    .getByRole('textbox', { name: 'Condiciones', exact: true })
    .fill('Entrega en tres días.');
  await expect(
    formulario.locator('nu-totales-cotizacion').getByText('$156.60', { exact: true }),
  ).toBeVisible();
  return formulario;
}
