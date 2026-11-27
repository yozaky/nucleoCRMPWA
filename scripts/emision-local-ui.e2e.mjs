import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrar, nuevo } from './ui-notas-venta-local-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';

test(
  'emitir sin red conserva intención tras recarga y confirma una sola venta',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      serviceWorkers: 'allow',
    });
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
      await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
      await expect(p.pagina.getByRole('alertdialog')).toContainText(
        'El servidor confirmará el saldo',
      );
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Emitir nota de venta', exact: true })
        .click();
      await expect(d.getByRole('status').filter({ hasText: 'Emisión pendiente de enviar.' }))
        .toBeVisible()
        .catch(async (error) => {
          throw new Error(
            String(error) +
              ' Avisos: ' +
              JSON.stringify(await d.getByRole('alert').allTextContents()),
          );
        });
      await expect(d.getByRole('button', { name: 'Editar borrador', exact: true })).toHaveCount(0);
      await p.pagina.reload();
      await expect(
        d.getByRole('status').filter({ hasText: 'Emisión pendiente de enviar.' }),
      ).toBeVisible({ timeout: 30000 });
      const antes = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int n FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(antes.rows[0].n, 0);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-nota-venta',
            'T7.6i',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(d.locator('nu-nota-venta-detalle > header > nu-estado-etiqueta')).toHaveText(
        'emitida',
        { timeout: 30000 },
      );
      const despues = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT count(*)::int n,min(saldo::text) saldo,min(total::text) total FROM nota_venta WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.equal(despues.rows[0].n, 1);
      assert.equal(despues.rows[0].saldo, despues.rows[0].total);
    } finally {
      await p.cerrar();
    }
  },
);
