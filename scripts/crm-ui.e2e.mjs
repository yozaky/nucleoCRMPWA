import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';

for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of ['light', 'dark']) {
    test(`CRM notas e historial ${width} ${tema}`, { timeout: 120000 }, async () => {
      const p = await abrirCatalogo(width, height, /** @type {'light'|'dark'} */ (tema));
      try {
        const r = await enEmpresa(p.cuenta.id, async () => {
          const c = await cliente.query(
            "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería del Centro',$2) RETURNING id",
            [p.cuenta.id, p.cuenta.membresia_id],
          );
          const id = c.rows[0].id;
          await cliente.query(
            "INSERT INTO actividad(empresa_id,cliente_id,autor_id,tipo,resumen,ocurrio_en) VALUES($1,$2,$3,'llamada','Solicitó seguimiento de su compra',now())",
            [p.cuenta.id, id, p.cuenta.membresia_id],
          );
          return id;
        });
        await p.pagina.goto(`${p.base}/clientes/${r}`);
        await expect(
          p.pagina.getByRole('heading', { name: 'Papelería del Centro', exact: true }),
        ).toBeVisible({ timeout: 30000 });
        await p.pagina.locator('ion-segment-button[value="notas"]').click();
        const panel = p.pagina.locator('nu-historial-cliente');
        await panel
          .getByLabel('Nueva nota', { exact: true })
          .fill('Preparar propuesta para el viernes.', { timeout: 5000 });
        await panel.getByRole('button', { name: 'Guardar nota', exact: true }).click();
        await expect(
          panel
            .locator('ion-list')
            .getByText('Preparar propuesta para el viernes.', { exact: true }),
        ).toBeVisible({ timeout: 30000 });
        const n = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT count(*) FROM nota WHERE empresa_id=$1 AND cliente_id=$2', [
            p.cuenta.id,
            r,
          ]),
        );
        assert.equal(n.rows[0].count, '1');
        await revisarCatalogo(p.pagina, 'nu-historial-cliente', 'T5.2a', `${width}-${tema}`);
        await panel.getByRole('button', { name: 'Línea de tiempo', exact: true }).click();
        await expect(
          panel.getByText('Solicitó seguimiento de su compra', { exact: true }),
        ).toBeVisible();
      } catch (e) {
        await p.pagina.screenshot({ path: 'tmp/crm-ui-error.png' });
        throw e;
      } finally {
        await p.cerrar();
      }
    });
  }
