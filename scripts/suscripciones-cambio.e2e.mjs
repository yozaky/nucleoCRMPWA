import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { entrada, ofertaSintetica } from './auth-fixture.mjs';
import {
  configurarOfertaStripe,
  configurarRenovacionStripe,
  enlace,
  evento,
  factura,
  facturaInicial,
  facturaRenovada,
  fijarFinStripe,
  perderRespuestaProgramacion,
  procesarBandejaStripe,
} from './stripe-prueba.mjs';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'Plan y uso retoma el cambio y refleja la oferta nueva al acreditar la renovación',
  { timeout: 120_000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const limite = Math.floor(Date.now() / 1000) + 240;
      fijarFinStripe(limite);
      const ruta = p.base + '/ajustes/plan';
      await p.pagina.route(enlace, (rutaStripe) =>
        rutaStripe.fulfill({ status: 302, headers: { location: ruta + '?pago=enviado' } }),
      );
      await p.pagina.goto(ruta);
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      const pago = vista.locator('nu-pago-suscripcion');
      const password = pago.getByLabel('Contraseña actual', { exact: true });
      const confirmar = pago.getByRole('button', { name: 'Confirmar cambio', exact: true });
      await pago.getByRole('button', { name: 'Probar pago de Inicio' }).click();
      await password.fill(entrada().password);
      await pago.getByRole('button', { name: 'Continuar a Stripe' }).click();
      await expect(pago.getByRole('button', { name: 'Consultar pago' })).toBeVisible();
      assert.equal(
        (await evento('invoice.payment_succeeded', factura(facturaInicial))).status,
        204,
      );
      await procesarBandejaStripe();
      await pago.getByRole('button', { name: 'Consultar pago' }).click();
      await expect(vista.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();

      const desde = new Date(Date.now() - 60_000);
      await ofertaSintetica({
        plan: 'inicio',
        version: 1,
        precio: 'price_PruebaInicioMensual',
        periodicidad: 'mensual',
        base: 19900,
        impuesto: 3184,
        desde,
      });
      await ofertaSintetica({
        plan: 'negocio',
        version: 1,
        precio: 'price_NegocioCambioUIMensual',
        periodicidad: 'mensual',
        base: 39900,
        impuesto: 6384,
        desde,
      });
      const precio = 'price_NegocioCambioUIAnual';
      const oferta_id = await ofertaSintetica({
        plan: 'negocio',
        version: 1,
        precio,
        periodicidad: 'anual',
        base: 399000,
        impuesto: 63840,
        desde,
      });
      configurarOfertaStripe(precio, 462840, 'year');
      await p.pagina.goto(ruta);
      await pago.getByRole('button', { name: 'Elegir otro plan' }).click();
      const selector = pago.locator('nu-selector-oferta');
      await expect(selector.getByRole('radio', { name: /Inicio/ })).toHaveCount(0);
      await selector.locator('ion-segment-button[value="anual"]').click();
      await selector.getByRole('radio', { name: /Negocio/ }).click();
      await pago.getByRole('button', { name: 'Programar cambio', exact: true }).click();
      await expect(pago.getByText('$4,628.40 MXN, IVA incluido.', { exact: false })).toBeVisible();
      const preparar = p.pagina.waitForResponse((r) => r.url().endsWith('/pago/preparar-cambio'));
      perderRespuestaProgramacion();
      await password.fill(entrada().password);
      await confirmar.click();
      const autorizada = await preparar;
      assert.equal(autorizada.request().postDataJSON().oferta_id, oferta_id);
      const { id: cambio } = await autorizada.json();
      await expect(pago.getByText('Cambio por confirmar', { exact: true })).toBeVisible();
      await pago.getByRole('button', { name: 'Reintentar cambio' }).click();
      await password.fill(entrada().password);
      await confirmar.click();
      await expect(pago.getByText('Cambio programado', { exact: true })).toBeVisible();
      await expect(vista.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await p.pagina.reload();
      await expect(pago.getByText('Cambio programado', { exact: true })).toBeVisible();
      await expect(pago.getByText(/Renueva el/)).toBeVisible();
      await p.pagina.mouse.move(1, 1);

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
          await expect(pago.getByRole('button', { name: 'Cancelar renovación' })).toHaveCSS(
            'background-color',
            tema === 'dark' ? 'rgb(27, 28, 33)' : 'rgb(255, 255, 255)',
          );
          await expect(p.pagina.locator('ion-toast')).toHaveCount(0, { timeout: 8_000 });
          await revisar(
            p.pagina,
            'nu-pago-suscripcion',
            (tema === 'light' ? 'claro' : 'oscuro') + `-${width}x${height}`,
            'T-SUS.7c4',
          );
        }

      configurarRenovacionStripe(limite, true, {
        motivo: 'subscription_update',
        cambio,
        plazo: 365,
        usarOferta: true,
      });
      assert.equal(
        (await evento('invoice.payment_succeeded', factura(facturaRenovada))).status,
        204,
      );
      await procesarBandejaStripe();
      await vista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(vista.getByRole('heading', { name: 'Negocio', exact: true })).toBeVisible();
      await expect(
        pago.getByText('La renovación automática de Negocio está activa.'),
      ).toBeVisible();
      await expect(pago.getByText('Cambio programado', { exact: true })).toHaveCount(0);
      await expect(vista.getByText('Periodicidad actual: anual.', { exact: false })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
