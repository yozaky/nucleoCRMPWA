import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
test(
  'conteo final cero y milésimas, delta oficial y capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const s = await productosStock(p, 1, '0', '5.001');
      await p.pagina.goto(p.base + '/inventario');
      const lista = p.pagina.locator('nu-existencias');
      await lista.getByRole('button', { name: 'Actualizar existencias', exact: true }).click();
      await expect(lista.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
        { timeout: 20000 },
      );
      await lista.getByRole('link', { name: 'Registrar movimiento', exact: true }).click();
      const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
      await expect(
        f.getByRole('button', { name: 'Registrar movimiento', exact: true }),
      ).toBeEnabled();
      await f.locator('ion-select[label="Tipo de movimiento"]').click();
      await p.pagina.getByRole('radio', { name: 'Conteo físico', exact: true }).click();
      await f.locator('ion-select[label="Producto"]').click();
      await p.pagina
        .getByRole('radio', { name: 'Artículo sintético 000 · SINT-000', exact: true })
        .click();
      await f.getByLabel('Conteo físico final', { exact: true }).fill('0');
      await f.getByRole('textbox', { name: 'Motivo', exact: true }).fill('Conteo físico sintético');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          await p.pagina.setViewportSize({ width: width ?? 375, height: height ?? 812 });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-movimiento-formulario',
            'T7.5g',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
          if (width === 375 && process.argv.includes('--capturas')) {
            await f.getByRole('textbox', { name: 'Motivo', exact: true }).scrollIntoViewIfNeeded();
            await p.pagina.screenshot({
              path: path.join(
                RAIZ_REPOSITORIO,
                'docs/capturas/T7.5g',
                `${tema === 'light' ? 'claro' : 'oscuro'}-375x812-inferior.png`,
              ),
              animations: 'disabled',
            });
          }
        }
      await expect(f.getByLabel('Costo unitario (opcional)', { exact: true })).toHaveCount(0);
      await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
      const confirmarConteo = p.pagina.getByRole('button', {
        name: 'Registrar conteo',
        exact: true,
      });
      await confirmarConteo.click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      await expect(f.locator('dl')).toContainText('-5.001');
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, s.ids[0]],
        ),
      );
      assert.equal(r.rows[0].cantidad, '0.000');
      await f.getByRole('button', { name: 'Nueva captura', exact: true }).click();
      await f.locator('ion-select[label="Tipo de movimiento"]').click();
      await p.pagina.getByRole('radio', { name: 'Conteo físico', exact: true }).click();
      await f.locator('ion-select[label="Producto"]').click();
      await p.pagina
        .getByRole('radio', { name: 'Artículo sintético 000 · SINT-000', exact: true })
        .click();
      await f.getByLabel('Conteo físico final', { exact: true }).fill('0.001');
      await f
        .getByRole('textbox', { name: 'Motivo', exact: true })
        .fill('Segundo conteo sintético');
      await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
      await confirmarConteo.click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      const final = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT cantidad::text,(SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1) movimientos FROM existencia WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, s.ids[0]],
        ),
      );
      assert.deepEqual(final.rows, [{ cantidad: '0.001', movimientos: 3 }]);
    } finally {
      await p.cerrar();
    }
  },
);
