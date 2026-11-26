import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
for (const color of /** @type {const} */ (['light', 'dark']))
  for (const [w, h] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(`categorías reales ${w} ${color}`, { timeout: 120000 }, async () => {
      const c = await abrirCatalogo(w, h, color);
      try {
        const p = c.pagina;
        await p
          .locator('nu-productos')
          .getByRole('link', { name: 'Categorías', exact: true })
          .click();
        const v = p.locator('nu-categorias').filter({ visible: true });
        const modal = p.getByRole('dialog', { name: /categoría$/i });
        const nueva = v.getByRole('button', { name: 'Nueva categoría', exact: true });
        await nueva.click();
        await expect(modal).toBeVisible();
        const nombre = modal.getByLabel('Nombre de categoría', { exact: true });
        const ayuda = modal.getByRole('button', {
          name: 'Ayuda sobre Nombre de categoría',
          exact: true,
        });
        await ayuda.click();
        await expect(nombre).toHaveAccessibleDescription(/Café para agrupar/);
        await revisarCatalogo(p, 'nu-categorias', 'T-UX.9g', `formulario-${w}-${color}`);
        await nombre.focus();
        await p.keyboard.press('Escape');
        await expect(ayuda).toBeFocused();
        await nombre.fill('Bebidas sintéticas');
        await modal.getByRole('button', { name: 'Guardar categoría', exact: true }).click();
        await expect(v.getByRole('status')).toHaveText('Categoría guardada.');
        await expect(
          v.getByText('Bebidas sintéticas', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        await v.getByRole('button', { name: 'Editar Bebidas sintéticas', exact: true }).click();
        await modal.getByLabel('Nombre de categoría', { exact: true }).fill('Café sintético');
        await modal.getByRole('button', { name: 'Guardar categoría', exact: true }).click();
        await expect(
          v.getByText('Café sintético', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        await nueva.click();
        await modal.getByLabel('Nombre de categoría', { exact: true }).fill('Molido');
        await modal.getByLabel('Buscar categoría madre', { exact: true }).fill('cafe');
        await modal.locator('ion-select').click();
        await p.getByRole('radio', { name: 'Café sintético', exact: true }).click();
        await modal.getByRole('button', { name: 'Guardar categoría', exact: true }).click();
        await expect(
          v.getByText('Molido', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        const filas = await enEmpresa(c.cuenta.id, () =>
          cliente.query(
            'SELECT id,nombre,padre_id,version FROM categoria_producto WHERE empresa_id=$1 AND eliminado_en IS NULL ORDER BY nombre',
            [c.cuenta.id],
          ),
        );
        assert.equal(filas.rowCount, 2);
        const padre = filas.rows.find((f) => f.nombre === 'Café sintético');
        const hija = filas.rows.find((f) => f.nombre === 'Molido');
        assert.ok(padre && hija);
        assert.equal(padre.version, 2);
        assert.equal(hija.padre_id, padre.id);
        await revisarCatalogo(p, 'nu-categorias', 'T-UX.9g', `categorias-${w}-${color}`);
        await v.getByRole('button', { name: 'Editar Café sintético', exact: true }).click();
        await modal.getByLabel('Buscar categoría madre', { exact: true }).fill('Molido');
        await modal.locator('ion-select').click();
        await p.getByRole('radio', { name: 'Molido', exact: true }).click();
        await modal.getByRole('button', { name: 'Guardar categoría', exact: true }).click();
        await expect(v.getByRole('alert')).toContainText('descendientes');
        await modal.getByRole('button', { name: 'Cerrar formulario', exact: true }).click();
        await p.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
        await expect(modal).toHaveCount(0);
        await c.contexto.setOffline(true);
        await expect(nueva).toHaveCount(0);
        await expect(
          v.getByText('Molido', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        await c.contexto.setOffline(false);
        await expect(nueva).toBeVisible();
        await v.getByRole('button', { name: 'Eliminar Café sintético', exact: true }).click();
        await expect(p.getByRole('alertdialog')).toHaveAccessibleName(
          'Eliminar categoría: Café sintético',
        );
        await p.getByRole('button', { name: 'Eliminar categoría', exact: true }).click();
        await expect(v.getByRole('alert')).toContainText('Reasigna');
        await v.getByRole('button', { name: 'Eliminar Molido', exact: true }).click();
        await p.getByRole('button', { name: 'Eliminar categoría', exact: true }).click();
        await expect(v.getByRole('status')).toHaveText('Categoría eliminada.');
        await expect(v.getByText('Molido', { exact: true }).filter({ visible: true })).toHaveCount(
          0,
        );
        await v.getByRole('link', { name: 'Volver a productos', exact: true }).click();
        await p
          .locator('nu-productos')
          .filter({ visible: true })
          .getByRole('link', { name: 'Nuevo producto', exact: true })
          .click();
        const f = p.locator('nu-producto-formulario').filter({ visible: true });
        await f.getByLabel('Nombre', { exact: true }).fill('Producto categorizado');
        await f.getByLabel('Buscar categoría', { exact: true }).fill('cafe');
        await f.locator('nu-selector-categoria ion-select').click();
        await p.getByRole('radio', { name: 'Café sintético', exact: true }).click();
        await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
        await expect(f.getByRole('status').filter({ hasText: 'Producto guardado.' })).toHaveText(
          'Producto guardado.',
        );
        const productos = await enEmpresa(c.cuenta.id, () =>
          cliente.query('SELECT categoria_id FROM producto WHERE empresa_id=$1', [c.cuenta.id]),
        );
        assert.equal(productos.rows[0].categoria_id, padre.id);
      } finally {
        await c.cerrar();
      }
    });
