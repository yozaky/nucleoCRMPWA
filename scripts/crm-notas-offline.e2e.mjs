import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { esperarColaCrm } from './crm-sin-red-prueba.mjs';
for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark']))
    test(`Nota sin red ${width} ${tema}`, { timeout: 90000 }, async () => {
      const p = await abrirCatalogo(width, height, tema);
      try {
        const r = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sin red',$2) RETURNING id",
            [p.cuenta.id, p.cuenta.membresia_id],
          ),
        );
        const id = r.rows[0].id;
        await p.pagina.goto(`${p.base}/clientes/${id}`);
        await p.pagina.locator('ion-segment-button[value="notas"]').click();
        const panel = p.pagina.locator('nu-historial-cliente');
        await expect(panel.getByLabel('Nueva nota', { exact: true })).toBeVisible();
        await esperarColaCrm(p.pagina);
        await p.contexto.setOffline(true);
        await panel.getByLabel('Nueva nota', { exact: true }).fill('Nota capturada sin conexión.');
        await panel.getByRole('button', { name: 'Guardar nota', exact: true }).click();
        await expect(
          panel.getByText('Nota capturada sin conexión.', { exact: true }),
        ).toBeVisible();
        await expect(panel.getByText('Pendiente de enviar', { exact: true })).toBeVisible();
        await revisarCatalogo(p.pagina, 'nu-historial-cliente', 'T5.3g', `${width}-${tema}`);
        await p.contexto.setOffline(false);
        await esperarColaCrm(p.pagina);
        await expect(panel.getByText('Pendiente de enviar', { exact: true })).toHaveCount(0);
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT contenido FROM nota WHERE empresa_id=$1 AND cliente_id=$2', [
            p.cuenta.id,
            id,
          ]),
        );
        assert.deepEqual(filas.rows, [{ contenido: 'Nota capturada sin conexión.' }]);
      } finally {
        await p.cerrar();
      }
    });
