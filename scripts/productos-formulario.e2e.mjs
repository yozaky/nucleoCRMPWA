import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
for (const color of /** @type {const} */ (['light', 'dark']))
  for (const [w, h] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(`formulario real de producto ${w} ${color}`, { timeout: 120000 }, async () => {
      const c = await abrirCatalogo(w, h, color);
      try {
        const { pagina: p } = c;
        await p
          .locator('nu-productos')
          .getByRole('link', { name: 'Nuevo producto', exact: true })
          .click();
        const f = p.locator('nu-producto-formulario').filter({ visible: true });
        const guardado = f.getByRole('status').filter({ hasText: 'Producto guardado.' });
        await expect(f.locator('form')).toBeVisible();
        await f.getByLabel('Nombre', { exact: true }).fill('Café sintético');
        await f.getByLabel('Precio de venta', { exact: true }).fill('1234.50');
        await f.getByLabel('Costo', { exact: true }).fill('12.34');
        await f.getByLabel('SKU', { exact: true }).fill('PRUEBA-001');
        await f.getByLabel('Stock mínimo', { exact: true }).fill('2.125');
        const precio = f.getByLabel('Precio de venta', { exact: true });
        const ayuda = f.getByRole('button', { name: 'Ayuda sobre Precio de venta', exact: true });
        await ayuda.click();
        await expect(precio).toHaveAccessibleDescription(/116.00/);
        await revisarPago(p, 'nu-producto-formulario', 'T-UX.9f');
        if (process.argv.includes('--capturas')) {
          const carpeta = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.9f');
          await mkdir(carpeta, { recursive: true });
          await f.getByText(/Si cobras 116.00/).scrollIntoViewIfNeeded();
          await p.screenshot({
            path: path.join(carpeta, `formulario-${w}-${color}.png`),
            animations: 'disabled',
          });
        }
        await precio.focus();
        await p.keyboard.press('Escape');
        await expect(ayuda).toBeFocused();
        await expect(ayuda).toHaveAttribute('aria-expanded', 'false');
        await c.contexto.setOffline(true);
        await expect(
          f.getByRole('button', { name: 'Guardar producto', exact: true }),
        ).toBeDisabled();
        await expect(f.getByLabel('Nombre', { exact: true })).toHaveValue('Café sintético');
        await c.contexto.setOffline(false);
        await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
        await expect(guardado).toHaveText('Producto guardado.');
        const r = await enEmpresa(c.cuenta.id, () =>
          cliente.query(
            'SELECT id, precio_venta::text,costo::text,stock_minimo::text,version FROM producto WHERE empresa_id=$1 AND sku=$2',
            [c.cuenta.id, 'PRUEBA-001'],
          ),
        );
        assert.equal(r.rowCount, 1);
        assert.equal(r.rows[0].precio_venta, '1234.50');
        assert.equal(r.rows[0].costo, '12.34');
        assert.equal(r.rows[0].stock_minimo, '2.125');
        await f.getByRole('link', { name: 'Consultar catálogo', exact: true }).click();
        const lista = p.locator('nu-productos').filter({ visible: true });
        await expect(lista.getByRole('status')).toHaveText('1 producto encontrado');
        await lista
          .getByRole('link', { name: 'Editar Café sintético', exact: true })
          .filter({ visible: true })
          .click();
        await expect(f.getByLabel('Nombre', { exact: true })).toHaveValue('Café sintético');
        await f.getByLabel('Nombre', { exact: true }).fill('Café editado');
        await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
        await expect(guardado).toHaveText('Producto guardado.');
        const actualizado = await enEmpresa(c.cuenta.id, () =>
          cliente.query('SELECT nombre,version FROM producto WHERE empresa_id=$1 AND id=$2', [
            c.cuenta.id,
            r.rows[0].id,
          ]),
        );
        assert.equal(actualizado.rows[0].nombre, 'Café editado');
        assert.equal(actualizado.rows[0].version, 2);
        const eliminar = f.getByRole('button', { name: 'Eliminar producto', exact: true });
        await eliminar.click();
        const confirmacion = p.getByRole('alertdialog', { name: '¿Eliminar producto?' });
        await expect(confirmacion).toContainText('Café editado');
        await confirmacion.getByRole('button', { name: 'Conservar producto' }).click();
        await expect(f.getByRole('status')).toHaveText('Producto guardado.');
        await eliminar.click();
        await confirmacion.getByRole('button', { name: 'Eliminar producto', exact: true }).click();
        await expect(f.getByRole('status')).toHaveText('Producto eliminado.');
        await f.getByRole('link', { name: 'Consultar catálogo', exact: true }).click();
        await expect(lista.getByRole('status')).toHaveText('0 productos encontrados');
      } finally {
        await c.cerrar();
      }
    });
