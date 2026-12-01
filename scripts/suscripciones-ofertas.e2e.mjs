import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { entrada, ofertaSintetica } from './auth-fixture.mjs';
import {
  configurarOfertaStripe,
  simularSandboxDesplegado,
  enlace,
  evento,
  factura,
  facturaInicial,
  procesarBandejaStripe,
} from './stripe-prueba.mjs';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'Plan y uso compara las seis ofertas y contrata Negocio anual al precio mostrado',
  { timeout: 120_000 },
  async () => {
    if (process.argv.includes('--demo-desplegada')) simularSandboxDesplegado();
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const desde = new Date(Date.now() - 60_000);
      let elegida = '';
      const planes = /** @type {const} */ ([
        ['inicio', 'Inicio', 14900],
        ['negocio', 'Negocio', 29900],
        ['crece', 'Crece', 49900],
      ]);
      for (const [plan, nombre, mensual] of planes) {
        for (const periodicidad of /** @type {const} */ (['mensual', 'anual'])) {
          const base = mensual * (periodicidad === 'anual' ? 10 : 1);
          const precio = `price_OfertaUI${nombre}${periodicidad}`;
          const id = await ofertaSintetica({
            plan,
            version: 1,
            precio,
            periodicidad,
            base,
            impuesto: (base * 16) / 100,
            desde,
          });
          if (plan === 'negocio' && periodicidad === 'anual') {
            elegida = id;
            configurarOfertaStripe(precio, 346840, 'year');
          }
        }
      }
      const volver = p.base + '/ajustes/plan?pago=enviado';
      await p.pagina.route(enlace, (ruta) =>
        ruta.fulfill({
          status: 302,
          headers: { location: volver },
        }),
      );
      await p.pagina.goto(p.base + '/ajustes/plan');
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      const pago = vista.locator('nu-pago-suscripcion');
      await expect(
        pago.getByText('Demostración. Usa una tarjeta de prueba. Sin cargos reales.'),
      ).toBeVisible();
      const selector = pago.locator('nu-selector-oferta');
      const continuar = pago.getByRole('button', { name: 'Continuar con el plan' });
      await expect(selector.getByRole('radio')).toHaveCount(3);
      await expect(selector.getByRole('radio', { name: /Negocio/ })).toContainText('$346.84 MXN');
      await expect(continuar).toBeDisabled();
      await selector.getByRole('radio', { name: /Inicio/ }).click();
      await expect(continuar).toBeEnabled();
      await selector.locator('ion-segment-button[value="anual"]').click();
      await expect(continuar).toBeDisabled();
      const negocio = selector.getByRole('radio', { name: /Negocio/ });
      await expect(negocio).toContainText('$3,468.40 MXN');
      await expect(negocio).toContainText('Ahorra $693.68 MXN al año');
      await expect(selector.getByRole('radio', { name: /Inicio/ })).toContainText('$345.68 MXN');
      await expect(selector.getByRole('radio', { name: /Crece/ })).toContainText('$1,157.68 MXN');
      await negocio.click();
      await expect(continuar).toBeEnabled();

      await continuar.click();
      await expect(pago.getByText('Negocio anual', { exact: true })).toBeVisible();
      await expect(pago.getByText('$3,468.40 MXN, IVA incluido.', { exact: false })).toBeVisible();
      await expect(
        pago.getByText('Oferta anual. Ahorras $693.68 MXN', { exact: false }),
      ).toBeVisible();
      await expect(pago.getByText(/El cobro se repetirá cada año/)).toBeVisible();
      await pago.getByLabel('Contraseña actual', { exact: true }).fill(entrada().password);
      const autorizacion = p.pagina.waitForRequest(
        (r) => r.method() === 'POST' && r.url().endsWith('/suscripcion/pago/autorizar'),
      );
      await pago.getByRole('button', { name: 'Continuar a Stripe' }).click();
      assert.equal((await autorizacion).postDataJSON().oferta_id, elegida);
      await expect(pago.getByText('Esperamos la confirmación del pago de Stripe.')).toBeVisible();
      await expect(pago.getByText('Pago pendiente por $3,468.40 MXN.')).toBeVisible();
      await expect(pago.getByRole('button', { name: 'Consultar pago' })).toHaveCount(0);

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
          await expect(p.pagina.locator('ion-toast')).toHaveCount(0, { timeout: 8_000 });
          await revisar(
            p.pagina,
            'nu-pago-suscripcion',
            (tema === 'light' ? 'claro' : 'oscuro') + `-${width}x${height}`,
            'T-SUS.8f',
          );
        }

      const inventario = p.pagina
        .getByRole('navigation', { name: 'Navegación principal de escritorio' })
        .getByText('Inventario', { exact: true });
      await expect(inventario).toHaveCount(0);
      assert.equal(
        (await evento('invoice.payment_succeeded', factura(facturaInicial))).status,
        204,
      );
      await procesarBandejaStripe();
      await expect(vista.getByRole('heading', { name: 'Negocio', exact: true })).toBeVisible({
        timeout: 12_000,
      });
      await expect(pago.getByText('Stripe confirmó el pago de Negocio.')).toBeVisible();
      await expect(vista.getByText('Inventario', { exact: true }).locator('..')).toContainText(
        'Incluido',
      );
      await expect(inventario).toBeVisible();
      await expect(vista.getByText('Periodicidad actual: anual.', { exact: false })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
