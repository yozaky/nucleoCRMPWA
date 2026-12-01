import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
test(
  'existencias locales con cursor, búsqueda, almacenes y seis capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const stock = await productosStock(p, 52, '1.000', '12.001');
      const otro = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO almacen(empresa_id,nombre,es_principal) VALUES($1,'Reserva sintética',false) RETURNING id",
          [p.cuenta.id],
        ),
      );
      await p.pagina.goto(p.base + '/inventario');
      const panel = p.pagina.locator('nu-existencias');
      await panel.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(
        panel.getByRole('status').filter({ hasText: 'productos encontrados' }),
      ).toHaveText('52 productos encontrados', { timeout: 20000 });
      await expect(panel.getByRole('list', { name: 'Galería de existencias' })).toBeVisible();
      await panel.locator('ion-segment-button[value=lista]').click();
      await expect(panel.locator('cdk-virtual-scroll-viewport ion-item').first()).toContainText(
        '12.001',
      );
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.getByText('Página 2', { exact: true })).toBeVisible();
      await panel.getByRole('button', { name: 'Anterior', exact: true }).click();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          await p.pagina.setViewportSize({ width: width ?? 375, height: height ?? 812 });
          await expect(panel.locator('table')).toHaveCount((width ?? 375) < 768 ? 0 : 1);
          await expect(panel.locator('cdk-virtual-scroll-viewport')).toHaveCount(
            (width ?? 375) < 768 ? 1 : 0,
          );
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-existencias',
            'T-UX.8c2/existencias',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.getByText('Página 2', { exact: true })).toBeVisible();
      await expect(panel.locator('tbody tr')).toHaveCount(2);
      await panel.getByLabel('Buscar productos', { exact: true }).fill('SINT-051');
      await expect(panel.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
      );
      await expect(panel.locator('tbody tr')).toHaveCount(1);
      await panel
        .getByLabel('Buscar productos', { exact: true })
        .fill('Sin coincidencia sintética');
      await expect(
        panel.getByText('No hay productos con esa búsqueda.', { exact: true }),
      ).toBeVisible();
      await panel.getByRole('button', { name: 'Quitar filtros', exact: true }).click();
      await panel.locator('ion-select').filter({ hasText: 'Almacén' }).click();
      await p.pagina.getByRole('radio', { name: 'Reserva sintética', exact: true }).click();
      await expect(panel.locator('tbody tr').first()).toContainText('0');
      await expect(panel.locator('ion-select').filter({ hasText: 'Almacén' })).toHaveJSProperty(
        'value',
        String(otro.rows[0].id),
      );
      await p.contexto.setOffline(true);
      await panel.getByLabel('Buscar productos', { exact: true }).fill('SINT-051');
      await expect(panel.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
      );
      await expect(panel.getByRole('button', { name: 'Sincronizar', exact: true })).toBeDisabled();
      const libro = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int total FROM movimiento_inventario WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.equal(libro.rows[0].total, 52);
      assert.equal(stock.ids.length, 52);
    } finally {
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador']))
  test(`consulta de inventario para ${rol}`, { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'dark', rol, 'negocio');
    try {
      await productosStock(p, 1, '0.001', '0.001');
      await p.pagina.goto(p.base + '/inventario');
      const panel = p.pagina.locator('nu-existencias');
      await panel.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(panel.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
        { timeout: 20000 },
      );
      if (rol !== 'caja_almacen')
        await expect(panel.getByRole('button', { name: /Agregar imagen/ })).toHaveCount(0);
      await panel.locator('ion-segment-button[value=lista]').click();
      await expect(panel.locator('cdk-virtual-scroll-viewport ion-item')).toContainText('0.001');
      await expect(panel.getByText('Costo', { exact: true })).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  });
test('el plan sin inventario rechaza la ruta', { timeout: 90000 }, async () => {
  const p = await abrirCatalogo(375, 812, 'light');
  try {
    await p.pagina.goto(p.base + '/inventario');
    await expect(
      p.pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
    ).toBeVisible();
  } finally {
    await p.cerrar();
  }
});
