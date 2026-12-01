import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { entrada } from './auth-fixture.mjs';
import {
  actualizacionesTarjeta,
  clienteId,
  configurarPortalStripe,
  enlace,
  enlacePortal,
  evento,
  factura,
  facturaInicial,
  procesarBandejaStripe,
  tarjetaNuevaStripe,
} from './stripe-prueba.mjs';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'Plan y uso abre Stripe para cambiar la tarjeta y conserva la cobertura',
  { timeout: 120_000 },
  async () => {
    configurarPortalStripe(true);
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const ruta = p.base + '/ajustes/plan';
      await p.pagina.route(enlace, (r) =>
        r.fulfill({ status: 302, headers: { location: ruta + '?pago=enviado' } }),
      );
      await p.pagina.route(enlacePortal, (r) =>
        r.fulfill({ status: 302, headers: { location: ruta + '?tarjeta=regreso' } }),
      );
      await p.pagina.goto(ruta);
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      const pago = vista.locator('nu-pago-suscripcion');
      const actualizar = pago.getByRole('button', { name: 'Actualizar tarjeta', exact: true });
      const confirmar = pago.getByRole('button', { name: 'Continuar a Stripe', exact: true });
      const password = pago.getByLabel('Contraseña actual', { exact: true });
      await expect(actualizar).toHaveCount(0);
      await pago.getByRole('button', { name: 'Probar pago de Inicio' }).click();
      await password.fill(entrada().password);
      await confirmar.click();
      await expect(pago.getByRole('button', { name: 'Consultar pago' })).toBeVisible();
      assert.equal(
        (await evento('invoice.payment_succeeded', factura(facturaInicial))).status,
        204,
      );
      await procesarBandejaStripe();
      await pago.getByRole('button', { name: 'Consultar pago' }).click();
      await expect(vista.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();

      await p.pagina.goto(ruta);
      await actualizar.click();
      await p.pagina.mouse.move(1, 1);
      await p.pagina.waitForLoadState('networkidle');
      const fecha = await vista.locator('.vigencia dd').nth(1).innerText();
      await expect(
        pago.getByText('Actualiza la tarjeta de tus próximas renovaciones en Stripe.'),
      ).toBeVisible();
      await expect(confirmar).toBeDisabled();

      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          const documento = expect(p.pagina.locator('html'));
          if (tema === 'dark') await documento.toHaveClass(/ion-palette-dark/);
          else await documento.not.toHaveClass(/ion-palette-dark/);
          await expect(vista.locator('.resumen-plan')).toHaveCSS(
            'background-color',
            tema === 'dark' ? 'rgb(27, 28, 33)' : 'rgb(255, 255, 255)',
          );
          await expect(p.pagina.locator('ion-toast')).toHaveCount(0, { timeout: 8_000 });
          await revisar(
            p.pagina,
            'nu-pago-suscripcion',
            (tema === 'light' ? 'claro' : 'oscuro') + `-${width}x${height}`,
            'T-SUS.7d2',
          );
        }

      await password.fill(entrada().password);
      const portal = p.pagina.waitForResponse((r) => r.url().endsWith('/pago/portal'));
      await confirmar.click();
      assert.equal((await portal).status(), 200);
      await p.pagina.waitForURL(ruta + '?tarjeta=regreso');
      tarjetaNuevaStripe('pm_TarjetaPortalSintetica');
      const anterior = { invoice_settings: { default_payment_method: null } };
      assert.equal((await evento('customer.updated', { id: clienteId }, { anterior })).status, 204);
      await procesarBandejaStripe();
      assert.equal(actualizacionesTarjeta, 1);
      await expect(vista.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await expect(vista.locator('.vigencia dd').nth(1)).toHaveText(fecha);
      await expect(actualizar).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
