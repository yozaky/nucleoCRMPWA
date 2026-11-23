import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago as revisarVista } from './ui-pagos-prueba.mjs';

test(
  'Inicio Gratis muestra accesos reales, estado del dispositivo y seis capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await p.pagina.goto(p.base + '/inicio');
      const inicio = p.pagina.locator('nu-inicio').filter({ visible: true });
      await expect(inicio.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await expect(
        inicio.getByRole('link', { name: 'Agregar cliente', exact: true }),
      ).toBeVisible();
      await expect(inicio.locator('.rejilla-modulos .tarjeta-modulo')).toHaveCount(2);
      await expect(inicio.getByText('Plan Gratis', { exact: true })).toBeVisible();
      await expect(inicio.getByRole('link', { name: 'Registrar cobro', exact: true })).toHaveCount(
        0,
      );
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.evaluate(async () => {
            await globalThis.document.fonts.ready;
            await new Promise((r) =>
              globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r)),
            );
          });
          await revisarVista(
            p.pagina,
            'nu-inicio',
            'T-UX.7a4b2a/inicio',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await inicio.getByRole('link', { name: 'Agregar cliente', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Nuevo cliente', exact: true }),
      ).toBeVisible();
      await p.pagina.goto(p.base + '/inicio');
      await p.pagina
        .locator('nu-inicio')
        .getByRole('link', { name: 'Revisar sincronización', exact: true })
        .click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Sincronización', exact: true }),
      ).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);

for (const rol of /** @type {const} */ (['caja_almacen', 'contador']))
  test(`Inicio respeta las acciones de ${rol}`, { timeout: 120000 }, async () => {
    const p = await abrirCatalogo(1280, 800, 'light', rol, 'negocio');
    try {
      await p.pagina.goto(p.base + '/inicio');
      const inicio = p.pagina.locator('nu-inicio').filter({ visible: true });
      await expect(inicio.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await expect(inicio.getByRole('link', { name: 'Agregar cliente', exact: true })).toHaveCount(
        0,
      );
      await expect(inicio.getByRole('link', { name: 'Nueva cotización', exact: true })).toHaveCount(
        0,
      );
      if (rol === 'caja_almacen') {
        await expect(
          inicio.getByRole('link', { name: 'Registrar cobro', exact: true }),
        ).toBeVisible();
        await inicio.getByRole('link', { name: 'Nueva nota de venta', exact: true }).click();
        await expect(
          p.pagina.getByRole('heading', { name: 'Nueva nota de venta', exact: true }),
        ).toBeVisible();
      } else await expect(inicio.locator('.acciones')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  });

test('Inicio se reabre sin conexión con los derechos guardados', { timeout: 180000 }, async () => {
  const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis', { serviceWorkers: 'allow' });
  try {
    await p.pagina.goto(p.base + '/inicio');
    await expect(p.pagina.locator('nu-inicio .negocio')).toHaveText('Empresa sintética');
    await p.pagina.waitForLoadState('networkidle');
    await p.contexto.setOffline(true);
    await p.pagina.reload();
    const inicio = p.pagina.locator('nu-inicio').filter({ visible: true });
    await expect(inicio.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
    await expect(inicio.locator('.negocio')).toHaveText('Tu negocio');
    await expect(inicio.locator('.acciones')).toHaveCount(0);
    await expect(inicio.locator('.estado [role="status"]')).toContainText('Sin conexión');
    assert.equal(await inicio.locator('.rejilla-modulos .tarjeta-modulo').count(), 2);
  } finally {
    await p.contexto.setOffline(false);
    await p.cerrar();
  }
});
