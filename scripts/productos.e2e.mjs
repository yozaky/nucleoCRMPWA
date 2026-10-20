import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
process.argv.push('--completo');
await import('./productos-imagen.e2e.mjs');
for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador']))
  test(`permisos reales del catálogo para ${rol}`, { timeout: 120000 }, async () => {
    const c = await abrirCatalogo(1280, 800, 'light', rol);
    try {
      const p = c.pagina;
      const lista = p.locator('nu-productos');
      const mueve = rol === 'caja_almacen';
      await expect(lista.getByRole('link', { name: 'Nuevo producto', exact: true })).toHaveCount(
        mueve ? 1 : 0,
      );
      await p.goto(`${c.base}/productos/nuevo`);
      if (!mueve) {
        await expect(
          p.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
        ).toBeVisible();
        return;
      }
      const f = p.locator('nu-producto-formulario');
      await expect(f.getByLabel('Nombre', { exact: true })).toBeVisible();
      await expect(f.getByLabel('Costo', { exact: true })).toHaveCount(0);
      await f.getByLabel('Nombre', { exact: true }).fill('Producto desde almacén');
      await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
      await expect(f.getByText('Producto guardado.', { exact: true })).toBeVisible();
      const r = await enEmpresa(c.cuenta.id, () =>
        cliente.query('SELECT costo FROM producto WHERE empresa_id=$1', [c.cuenta.id]),
      );
      assert.equal(r.rows[0].costo, null);
    } finally {
      await c.cerrar();
    }
  });
