import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';
import { sembrarPanel, abrirPanel } from './ui-panel-prueba.mjs';
test(
  'comparación mensual, serie SVG y tabla accesible conservan importes exactos',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const { hoy } = await sembrarPanel(p);
      const panel = await abrirPanel(p),
        ventas = panel.locator('nu-ventas-panel');
      await expect(panel.locator('.importe')).toHaveText('$156.60');
      await expect(ventas).toContainText('$104.40');
      await expect(ventas).toContainText('50.00 % frente al mes anterior completo.');
      await expect(ventas.getByRole('img')).toBeVisible();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-panel', 'T8.1n');
          await revisar(
            p.pagina,
            'nu-panel .ventas',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T8.1n',
          );
        }
      await ventas.locator('summary').click();
      await expect(ventas.getByRole('table')).toBeVisible();
      await expect(
        ventas.getByRole('cell', { name: hoy.endsWith('-01') ? '$156.60' : '$56.60', exact: true }),
      ).toBeVisible();
      await revisarPago(p.pagina, 'nu-panel', 'T8.1n');
    } finally {
      await p.cerrar();
    }
  },
);
