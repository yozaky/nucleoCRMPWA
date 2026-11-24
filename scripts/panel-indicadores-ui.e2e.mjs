import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';
import { sembrarPanel, abrirPanel } from './ui-panel-prueba.mjs';
test(
  'seguimiento explica deuda, cierre, mínimos y tareas y abre vínculos autorizados',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await sembrarPanel(p, true);
      const panel = await abrirPanel(p),
        indicadores = panel.locator('nu-indicadores-panel');
      await expect(
        indicadores.locator('.indicador').filter({ hasText: 'Por cobrar' }),
      ).toContainText('$261.00');
      await expect(
        indicadores.locator('.indicador').filter({ hasText: 'Cotizaciones abiertas' }),
      ).toContainText('50.00 %');
      await expect(
        indicadores
          .locator('.indicador')
          .filter({ hasText: 'Bajo el mínimo' })
          .locator('.indicador-valor'),
      ).toHaveText('1');
      await expect(
        indicadores
          .locator('.indicador')
          .filter({ hasText: 'Tareas de hoy' })
          .locator('.indicador-valor'),
      ).toHaveText('1');
      await expect(indicadores.getByRole('link')).toHaveCount(4);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-panel', 'T8.1o');
          await revisar(
            p.pagina,
            'nu-panel .seguimiento',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T-UX.2c3/indicadores',
          );
        }
      await indicadores.getByRole('link', { name: 'Ver cotizaciones', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Cotizaciones', exact: true }),
      ).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
