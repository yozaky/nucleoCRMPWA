import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { cuentaArco, confirmarArco } from './arco-ui-prueba.mjs';
import { pedir } from './crm-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
const selector = 'nu-conservacion';
test(
  'programa y cancela desde privacidad; seis vistas, teclado y alcance visibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await cuentaArco(p);
      await pedir('POST', `clientes/${c.cliente_id}/privacidad/bloquear`, c.token, { version: 1 });
      await p.pagina.goto(p.base + `/clientes/${c.cliente_id}/privacidad`);
      await p.pagina.getByRole('link', { name: 'Conservación de datos', exact: true }).click();
      const panel = p.pagina.locator(selector);
      await panel.locator('ion-input input').fill('2090-01-01');
      await panel
        .getByRole('textbox', { name: 'Motivo y alcance de la revisión', exact: true })
        .fill('Conservación revisada para el caso sintético');
      await panel.getByRole('checkbox').click();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, selector, 'T8.4l3');
          if (process.argv.includes('--capturas')) {
            await panel
              .getByRole('heading', { name: 'Programar retiro operativo', exact: true })
              .evaluate((el) => el.scrollIntoView({ block: 'start' }));
            await mkdir(new URL('../docs/capturas/T8.4l3/', import.meta.url), { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(
                new URL(
                  `../docs/capturas/T8.4l3/${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
                  import.meta.url,
                ),
              ),
              animations: 'disabled',
            });
          }
        }
      const boton = panel.getByRole('button', { name: 'Programar retiro', exact: true });
      await boton.focus();
      await p.pagina.keyboard.press('Enter');
      await confirmarArco(p.pagina, 'Programar retiro');
      await expect(panel.locator('.resultado')).toHaveText('Programación registrada.');
      await expect(panel.locator('.estado')).toContainText('Programada');
      await panel.getByRole('button', { name: 'Cancelar programación', exact: true }).click();
      await confirmarArco(p.pagina, 'Cancelar programación');
      await expect(panel.locator('.estado')).toContainText('Cancelada');
      await enEmpresa(c.cuenta.id, async () =>
        assert.ok(
          (await cliente.query('SELECT bloqueado_en FROM cliente WHERE id=$1', [c.cliente_id]))
            .rows[0].bloqueado_en,
        ),
      );
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'conflicto conserva captura, salir pide confirmación y sin red no escribe',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await cuentaArco(p);
      await pedir('POST', `clientes/${c.cliente_id}/privacidad/bloquear`, c.token, { version: 1 });
      await p.pagina.goto(p.base + `/clientes/${c.cliente_id}/privacidad/conservacion`);
      const panel = p.pagina.locator(selector);
      await panel.locator('ion-input input').fill('2090-01-01');
      const motivo = panel.getByRole('textbox', {
        name: 'Motivo y alcance de la revisión',
        exact: true,
      });
      await motivo.fill('Revisión sintética conservada ante conflicto');
      await panel.getByRole('checkbox').click();
      await enEmpresa(c.cuenta.id, () =>
        cliente.query('UPDATE cliente SET nombre=nombre WHERE id=$1', [c.cliente_id]),
      );
      await panel.getByRole('button', { name: 'Programar retiro', exact: true }).click();
      await confirmarArco(p.pagina, 'Programar retiro');
      await expect(panel.getByRole('alert')).toContainText('Tu captura se conserva');
      await expect(motivo).toHaveValue('Revisión sintética conservada ante conflicto');
      await panel.getByRole('link', { name: 'Volver a privacidad', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Volver', exact: true })
        .click();
      await expect(motivo).toHaveValue('Revisión sintética conservada ante conflicto');
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Programar retiro', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
  },
);
