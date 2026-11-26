import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';
import { guardarPagoPendiente } from './ui-pago-pendiente-prueba.mjs';
import { crearId } from '../packages/shared/dist/index.js';
test(
  'lista y detalle distinguen recibo pendiente, sobreviven recarga y bloquean cancelar',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      serviceWorkers: 'allow',
    });
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/' + crearId());
      await expect(
        p.pagina.getByRole('heading', { name: 'Detalle del cobro', exact: true }),
      ).toBeVisible();
      await p.pagina.goto(p.base + '/cobranza/pagos');
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      const id = await guardarPagoPendiente(p, c);
      const lista = p.pagina.locator('nu-pagos').filter({ visible: true });
      await lista.getByRole('button', { name: 'Actualizar cobros', exact: true }).click();
      await expect(lista.locator('ion-item').first()).toContainText('Pendiente de enviar');
      await p.pagina.reload();
      await expect(lista.locator('ion-item').first()).toContainText('Pendiente de enviar', {
        timeout: 30000,
      });
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-pagos',
            'T7.6j',
            `lista-${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await p.pagina.goto(p.base + '/cobranza/pagos/' + id);
      await p.pagina.reload();
      const d = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Recibo local', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await expect(d.getByRole('button', { name: 'Cancelar cobro', exact: true })).toHaveCount(0);
      await expect(d.getByText('Captura local', { exact: true })).toBeVisible();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-pago',
            'T7.6j',
            `detalle-${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
    } finally {
      await p.cerrar();
    }
  },
);
