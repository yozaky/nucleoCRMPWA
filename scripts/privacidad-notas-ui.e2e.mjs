import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { esperarColaCrm } from './crm-sin-red-prueba.mjs';
test(
  'notas avisa sobre datos sensibles y conserva guardado offline en seis vistas',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético de notas',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        ),
      );
      const id = r.rows[0].id;
      await p.pagina.goto(`${p.base}/clientes/${id}`);
      await p.pagina.locator('ion-segment-button[value="notas"]').click();
      const panel = p.pagina.locator('nu-historial-cliente');
      const texto = 'No captures datos sensibles, como salud o religión, ni contraseñas.';
      await expect(panel.getByText(texto, { exact: true })).toBeVisible();
      await esperarColaCrm(p.pagina);
      await p.contexto.setOffline(true);
      await panel
        .getByLabel('Nueva nota', { exact: true })
        .fill('Seguimiento sintético sin información sensible');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-historial-cliente', 'T8.4n');
          if (process.argv.includes('--capturas')) {
            await panel
              .getByRole('heading', { name: 'Notas e historial', exact: true })
              .evaluate((el) => el.scrollIntoView({ block: 'start' }));
            await mkdir(new URL('../docs/capturas/T8.4n/', import.meta.url), { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(
                new URL(
                  `../docs/capturas/T8.4n/${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
                  import.meta.url,
                ),
              ),
              animations: 'disabled',
            });
          }
        }
      await panel.getByRole('button', { name: 'Guardar nota', exact: true }).click();
      await expect(panel.getByText('Pendiente de enviar', { exact: true })).toBeVisible();
      await p.contexto.setOffline(false);
      await p.pagina.goto(p.base + '/sincronizacion');
      await p.pagina
        .locator('nu-sync')
        .getByRole('button', { name: 'Sincronizar ahora', exact: true })
        .click();
      await esperarColaCrm(p.pagina);
      await p.pagina.goto(`${p.base}/clientes/${id}`);
      await p.pagina.locator('ion-segment-button[value="notas"]').click();
      await expect(
        panel.getByText('Seguimiento sintético sin información sensible', { exact: true }),
      ).toBeVisible();
      await expect(panel.getByText('Pendiente de enviar', { exact: true })).toHaveCount(0);
      await enEmpresa(p.cuenta.id, async () =>
        assert.equal(
          (await cliente.query('SELECT contenido FROM nota WHERE cliente_id=$1', [id])).rows[0]
            .contenido,
          'Seguimiento sintético sin información sensible',
        ),
      );
    } finally {
      await p.cerrar();
    }
  },
);
