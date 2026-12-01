import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { entrada } from './auth-fixture.mjs';
import {
  enlace,
  evento,
  factura,
  facturaInicial,
  iniciarWorkerStripePrueba,
  leerEventoStripe,
} from './stripe-prueba.mjs';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';

test(
  'El Dueño paga en Stripe de prueba y Núcleo confirma Inicio desde el evento firmado',
  {
    timeout: 180_000,
  },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    let worker;
    try {
      const destino = p.base + '/ajustes/plan?pago=enviado';
      await p.pagina.route(enlace, (ruta) =>
        ruta.fulfill({ status: 302, headers: { location: destino } }),
      );
      await p.pagina.goto(destino);
      const vista = p.pagina.locator('nu-plan').filter({ visible: true });
      const pago = vista.locator('nu-pago-suscripcion');
      const contrasena = pago.getByLabel('Contraseña actual', { exact: true });
      const password = entrada().password;
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(pago.getByText('Esperamos la confirmación', { exact: false })).toHaveCount(0);
      await expect(pago.getByText('$230.84 MXN al mes', { exact: false })).toBeVisible();
      await pago.getByRole('button', { name: 'Probar pago de Inicio' }).click();
      await expect(contrasena).toBeVisible();

      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          const nombre = `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`;
          await revisarPago(p.pagina, 'nu-plan', 'T-SUS.5b', width === 375 ? null : nombre);
          if (width === 375 && process.argv.includes('--capturas')) {
            await pago
              .getByRole('heading')
              .evaluate((titulo) => titulo.scrollIntoView({ block: 'center' }));
            const carpeta = new URL('../docs/capturas/T-SUS.5b/', import.meta.url);
            await mkdir(carpeta, { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(new URL(nombre + '.png', carpeta)),
              animations: 'disabled',
            });
          }
        }
      }

      await contrasena.fill('Contraseña de prueba incorrecta');
      await pago.getByRole('button', { name: 'Continuar a Stripe' }).click();
      await expect(pago.getByRole('alert')).toHaveText(/Confirma tu contraseña/);
      await expect(contrasena).toHaveValue('');
      await contrasena.fill(password);
      const checkout = p.pagina.waitForRequest((peticion) => peticion.url() === enlace);
      await pago.getByRole('button', { name: 'Continuar a Stripe' }).click();
      await checkout;
      await expect(pago.getByText('Esperamos la confirmación del pago de Stripe.')).toBeVisible();
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();
      await expect(pago.getByRole('button', { name: 'Consultar pago' })).toHaveCount(0);

      // La siguiente consulta falla antes de que llegue el evento firmado.
      const consultaPago = (/** @type {URL} */ url) => url.pathname.endsWith('/suscripcion/pago');
      await Promise.all([
        p.pagina.waitForResponse(
          (respuesta) => consultaPago(new URL(respuesta.url())) && respuesta.status() === 503,
        ),
        p.pagina.route(consultaPago, (ruta) => ruta.fulfill({ status: 503 }), { times: 1 }),
      ]);
      await expect(vista.getByRole('heading', { name: 'Gratis', exact: true })).toBeVisible();

      const id = 'evt_' + randomUUID().replaceAll('-', '');
      const respuesta = await evento('invoice.payment_succeeded', factura(facturaInicial), { id });
      assert.equal(respuesta.status, 204, await respuesta.text());
      assert.equal((await leerEventoStripe(id))[0].procesado, false);
      worker = await iniciarWorkerStripePrueba();
      await expect
        .poll(async () => (await leerEventoStripe(id))[0].procesado, { timeout: 25_000 })
        .toBe(true);
      await expect(vista.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible({
        timeout: 12_000,
      });
      await expect(pago.getByText('Stripe confirmó el pago de Inicio.')).toBeVisible();
      await expect(vista.getByText('Ventas y cobros', { exact: true }).locator('..')).toContainText(
        'Incluido',
      );

      await pago.getByRole('button', { name: 'Cancelar renovación' }).click();
      await contrasena.fill(password);
      await pago.getByRole('button', { name: 'Confirmar cancelación' }).click();
      await expect(pago.getByText('La renovación está cancelada.', { exact: false })).toBeVisible();
      await expect(vista.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
    } finally {
      await worker?.onModuleDestroy();
      await p.cerrar();
    }
  },
);
