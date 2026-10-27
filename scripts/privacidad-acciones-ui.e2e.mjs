import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { cuentaArco, seleccionarArco, confirmarArco } from './arco-ui-prueba.mjs';
import { entradaArco, rutaArco } from './arco-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
test(
  'desde ARCO se revoca y bloquea con confirmación; seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await cuentaArco(p),
        e = await entradaArco(c, c.cliente_id, 'cancelacion');
      assert.equal((await pedir('POST', rutaArco, c.token, e)).status, 201);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + e.id);
      await p.pagina
        .getByRole('link', { name: 'Gestionar datos del cliente', exact: true })
        .click();
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await expect(
        panel.getByRole('heading', { name: 'Acciones sobre los datos', exact: true }),
      ).toBeVisible();
      await seleccionarArco(
        p.pagina,
        'nu-privacidad-cliente',
        'Finalidad que se revoca',
        'Mensajes de seguimiento y cobro',
      );
      await panel.getByRole('button', { name: 'Revocar finalidad', exact: true }).click();
      await confirmarArco(p.pagina, 'Revocar finalidad');
      await expect(
        panel.getByText('Finalidad revocada. Evidencia conservada.', { exact: true }),
      ).toBeVisible();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-privacidad-cliente', 'T8.4k');
          if (process.argv.includes('--capturas')) {
            await panel
              .getByRole('heading', { name: 'Acciones sobre los datos', exact: true })
              .evaluate((el) => el.scrollIntoView({ block: 'start' }));
            await mkdir(new URL('../docs/capturas/T8.4k/', import.meta.url), { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(
                new URL(
                  `../docs/capturas/T8.4k/${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
                  import.meta.url,
                ),
              ),
              animations: 'disabled',
            });
          }
        }
      await panel.getByRole('button', { name: 'Bloquear cliente', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Volver', exact: true })
        .click();
      await expect(
        panel.getByRole('button', { name: 'Bloquear cliente', exact: true }),
      ).toBeEnabled();
      await panel.getByRole('button', { name: 'Bloquear cliente', exact: true }).click();
      await confirmarArco(p.pagina, 'Bloquear cliente');
      await expect(
        panel.getByText('Cliente bloqueado. Ventas y saldos conservados.', { exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByRole('button', { name: 'Bloquear cliente', exact: true }),
      ).toBeDisabled();
      await enEmpresa(c.cuenta.id, async () => {
        assert.ok(
          (await cliente.query('SELECT bloqueado_en FROM cliente WHERE id=$1', [c.cliente_id]))
            .rows[0].bloqueado_en,
        );
        assert.equal(
          (await cliente.query('SELECT estado FROM solicitud_arco WHERE id=$1', [e.id])).rows[0]
            .estado,
          'recibida',
        );
      });
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'un conflicto conserva finalidad y exige consultar; sin red no ejecuta acciones',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await cuentaArco(p);
      await p.pagina.goto(p.base + `/clientes/${c.cliente_id}/privacidad`);
      const panel = p.pagina.locator('nu-privacidad-cliente');
      await seleccionarArco(
        p.pagina,
        'nu-privacidad-cliente',
        'Finalidad que se revoca',
        'Promociones',
      );
      await enEmpresa(c.cuenta.id, () =>
        cliente.query('UPDATE cliente SET nombre=nombre WHERE id=$1', [c.cliente_id]),
      );
      await panel.getByRole('button', { name: 'Revocar finalidad', exact: true }).click();
      await confirmarArco(p.pagina, 'Revocar finalidad');
      await expect(panel.getByRole('alert')).toContainText('cambió');
      await expect(panel.locator('ion-select[label="Finalidad que se revoca"]')).toHaveJSProperty(
        'value',
        'marketing',
      );
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Bloquear cliente', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
  },
);
