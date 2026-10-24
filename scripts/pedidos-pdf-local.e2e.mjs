import assert from 'node:assert/strict';
import path from 'node:path';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrar, revisar } from './ui-cotizaciones-prueba.mjs';

/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function nuevo(p) {
  await p.pagina.goto(p.base + '/ventas/pedidos');
  await p.pagina.getByRole('link', { name: 'Nuevo pedido', exact: true }).click();
  const f = p.pagina.locator('nu-pedido-formulario').filter({ visible: true });
  await expect(
    p.pagina.locator('ion-select-option').filter({ hasText: 'Papelería sintética' }),
  ).toHaveCount(1);
  await p.pagina.waitForLoadState('networkidle');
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

for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark']))
    test(
      'el PDF persistente sobrevive a reinicio PWA: ' + width + ' ' + tema,
      { timeout: 180000 },
      async () => {
        const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio', {
          serviceWorkers: 'allow',
        });
        try {
          await sembrar(p);
          const f = await nuevo(p);
          await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('RESERVADO SINTETICO');
          await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
          const d = p.pagina.locator('nu-pedido').filter({ visible: true });
          await expect(
            d.getByRole('heading', { name: 'Borrador local', exact: true }),
          ).toBeVisible();
          const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
          await p.pagina.reload();
          await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible(
            { timeout: 30000 },
          );
          await expect(d.getByRole('button', { name: 'Ver PDF', exact: true })).toBeEnabled({
            timeout: 30000,
          });
          await d.getByRole('button', { name: 'Ver PDF', exact: true }).click();
          const visor = p.pagina.locator('nu-lector-pdf');
          await expect(visor.getByText('Texto de la página 1', { exact: true })).toBeVisible({
            timeout: 30000,
          });
          await visor.getByText('Texto de la página 1', { exact: true }).click();
          await expect(visor.locator('pre')).toContainText('Copia guardada en este dispositivo');
          await expect(visor.locator('pre')).toContainText('Borrador local');
          await expect(visor.locator('pre')).toContainText('156.60');
          await expect(visor.locator('pre')).not.toContainText('RESERVADO');
          await expect(visor.locator('pre')).not.toContainText('PED-000');
          await revisar(
            p.pagina,
            'nu-lector-pdf',
            (tema === 'light' ? 'claro' : 'oscuro') + '-' + width + 'x' + height,
            'T6.3i18',
          );
          await expect
            .poll(() =>
              visor.locator('canvas').evaluate((canvas) => {
                if (!(canvas instanceof globalThis.HTMLCanvasElement)) return 0;
                const ctx = canvas.getContext('2d');
                if (!ctx) return 0;
                const pixeles = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                let tinta = 0;
                for (let i = 0; i < pixeles.length; i += 16)
                  if (
                    pixeles[i + 3] &&
                    (pixeles[i] ?? 255) < 180 &&
                    (pixeles[i + 1] ?? 255) < 180 &&
                    (pixeles[i + 2] ?? 255) < 180
                  )
                    tinta++;
                return tinta;
              }),
            )
            .toBeGreaterThan(100);
          if (process.argv.includes('--capturas'))
            await p.pagina.screenshot({
              path: path.join(
                RAIZ_REPOSITORIO,
                'docs/capturas/T6.3i18',
                `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
              ),
              animations: 'disabled',
            });
          await p.pagina
            .locator('ion-modal')
            .getByRole('button', { name: 'Cerrar', exact: true })
            .click();
          await expect(p.pagina.locator('ion-modal')).toHaveCount(0);
          await p.contexto.setOffline(false);
          await d.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
          await expect(d.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible({
            timeout: 30000,
          });
          await d.getByRole('button', { name: 'Confirmar pedido', exact: true }).click();
          await p.pagina
            .getByRole('alertdialog')
            .getByRole('button', { name: 'Confirmar pedido', exact: true })
            .click();
          await expect(d.locator('nu-estado-etiqueta')).toHaveText('confirmado');
          await p.contexto.setOffline(true);
          await p.pagina.reload();
          await d.getByRole('button', { name: 'Ver PDF', exact: true }).click();
          await expect(visor.getByText('Texto de la página 1', { exact: true })).toBeVisible({
            timeout: 30000,
          });
          await visor.getByText('Texto de la página 1', { exact: true }).click();
          await expect(visor.locator('pre')).toContainText('PED-000001');
          await expect(visor.locator('pre')).toContainText('Confirmado');
          const r = await enEmpresa(p.cuenta.id, () =>
            cliente.query('SELECT id,total FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
          );
          assert.deepEqual(r.rows, [{ id, total: '156.60' }]);
        } finally {
          await p.cerrar();
        }
      },
    );
