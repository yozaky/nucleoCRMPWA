import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { nuevo, sembrar, revisar } from './ui-notas-venta-local-prueba.mjs';

for (const rol of /** @type {const} */ (['dueno', 'caja_almacen']))
  test('captura y edición local con catálogo sin REST: ' + rol, { timeout: 180000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'light', rol, 'inicio');
    let transferencias = 0;
    p.pagina.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/v1/notas-venta')) transferencias++;
    });
    try {
      await sembrar(p);
      const f = await nuevo(p);
      if (rol === 'dueno')
        for (const tema of /** @type {const} */ (['light', 'dark']))
          for (const [width, height] of /** @type {const} */ ([
            [375, 812],
            [768, 1024],
            [1280, 800],
          ])) {
            await p.pagina.emulateMedia({ colorScheme: tema });
            await p.pagina.setViewportSize({ width, height });
            await p.pagina.evaluate(async () => {
              await new Promise((r) =>
                globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r)),
              );
              await Promise.all(
                globalThis.document
                  .getAnimations()
                  .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                  .map((a) => a.finished.catch(() => {})),
              );
            });
            await revisar(
              p.pagina,
              'nu-nota-venta-formulario',
              `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
              'T6.6s7a',
            );
          }
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
      const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
      await expect(
        d.getByRole('button', { name: 'Emitir nota de venta', exact: true }),
      ).toBeEnabled();
      await d.getByRole('button', { name: 'Editar borrador', exact: true }).click();
      await expect(f.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Entrega en tres días.',
      );
      await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('Captura local editada.');
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(d.getByText('Captura local editada.', { exact: true })).toBeVisible();
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(d.getByRole('heading', { name: 'NV-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await expect(d.locator('nu-nota-venta-detalle nu-estado-nota-venta-local')).toBeHidden({
        timeout: 30000,
      });
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT id,notas,total FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.deepEqual(r.rows, [{ id, notas: 'Captura local editada.', total: '156.60' }]);
      assert.equal(transferencias, 0);
    } finally {
      await p.cerrar();
    }
  });
