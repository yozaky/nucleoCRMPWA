import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago, datoLocal } from './ui-pagos-prueba.mjs';
test(
  'dos cobros actualizan vistas conservadas y copias locales; la nueva captura queda vacía',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/clientes/' + c);
      const cuenta = p.pagina.locator('nu-estado-cuenta').filter({ visible: true });
      await expect(
        cuenta.getByRole('heading', { name: 'Papelería sintética', exact: true }),
      ).toBeVisible();
      await cuenta.getByRole('link', { name: 'Registrar cobro', exact: true }).click();
      const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true }),
        monto = f.getByRole('textbox', { name: 'Monto del cobro', exact: true });
      await expect(monto).toBeEnabled();
      await expect(
        f.getByRole('textbox', { name: 'Abono a NV-000003', exact: true }),
      ).toBeVisible();
      await monto.fill('60.06');
      await f.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      const d = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible();
      await d
        .getByRole('link', { name: 'Consultar estado de cuenta del cliente', exact: true })
        .click();
      await expect(cuenta.locator('dl dd')).toHaveText(['$0.00', '$0.00', '$0.00']);
      await cuenta.getByRole('link', { name: 'Registrar cobro', exact: true }).click();
      await expect(monto).toBeEnabled();
      await expect(monto).toHaveValue('');
      await monto.fill('0.01');
      await f.getByRole('link', { name: 'Volver a cobros', exact: true }).click();
      await expect(p.pagina.getByRole('alertdialog')).toBeVisible();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Seguir capturando', exact: true })
        .click();
      await expect(monto).toHaveValue('0.01');
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      await expect(d.getByRole('heading', { name: 'REC-000002', exact: true })).toBeVisible();
      await d
        .getByRole('link', { name: 'Consultar estado de cuenta del cliente', exact: true })
        .click();
      await expect(cuenta.locator('dl dd')).toHaveText(['$0.00', '$0.01', '-$0.01']);
      await expect
        .poll(() => datoLocal(p.pagina, 'cliente', p.cuenta.id, c, 'saldo_cache'), {
          timeout: 30000,
        })
        .toBe('-0.01');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.setViewportSize({ width, height });
          await revisarPago(
            p.pagina,
            'nu-estado-cuenta',
            'T7.1n',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      const n = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int cantidad FROM pago WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(n.rows[0].cantidad, 2);
    } finally {
      await p.cerrar();
    }
  },
);
