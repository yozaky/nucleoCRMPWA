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
/** @param {unknown} selector @returns {string[]} */
function pasosSelector(selector) {
  if (typeof selector === 'string') return [selector];
  if (Array.isArray(selector)) return selector.flatMap(pasosSelector);
  throw new Error('El selector de accesibilidad no es válido.');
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
  const pendientes = [];
  for (const v of analisis.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )) {
    if (v.id !== 'target-size') {
      pendientes.push(v);
      continue;
    }
    // Un borde del área desplazable puede cortar un control de 44 px.
    // Volver a medir a la vista; conservar cualquier incidencia que persista.
    for (const nodo of v.nodes) {
      await pagina.locator(pasosSelector(nodo.target).join(' ')).scrollIntoViewIfNeeded();
      const repetido = await new AxeBuilder({ page: pagina })
        .include(nodo.target)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      pendientes.push(
        ...repetido.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      );
    }
  }
  assert.deepEqual(
    pendientes.map((v) => ({
      id: v.id,
      nodos: v.nodes.map((n) => ({ selector: n.target, problema: n.failureSummary })),
    })),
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
  await p.pagina
    .getByRole('searchbox', { name: 'Cliente', exact: true })
    .fill('Papelería sintética');
  const opcion = p.pagina.getByRole('option', { name: 'Papelería sintética', exact: true });
  await expect(opcion).toHaveCount(1);
  await opcion.click();
  await expect(
    p.pagina.getByRole('listbox', { name: 'Clientes encontrados', exact: true }),
  ).toHaveCount(0);
  await p.pagina.getByRole('button', { name: '+ Agregar producto', exact: true }).click();
  const productos = p.pagina
    .locator('ion-modal')
    .filter({ has: p.pagina.getByText('Elegir producto', { exact: true }) });
  await expect(productos).toBeVisible();
  await productos.locator('ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(productos).not.toBeVisible();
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
