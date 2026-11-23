import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} vista */
async function capturas(p, vista) {
  for (const tema of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      await p.pagina.setViewportSize({ width: width ?? 375, height: height ?? 812 });
      if (vista === 'kardex') {
        await expect(p.pagina.locator('nu-kardex table')).toHaveCount((width ?? 375) < 768 ? 0 : 1);
        await expect(p.pagina.locator('nu-kardex cdk-virtual-scroll-viewport')).toHaveCount(
          (width ?? 375) < 768 ? 1 : 0,
        );
      }
      await p.pagina.emulateMedia({ colorScheme: tema });
      await revisarPago(
        p.pagina,
        'nu-kardex',
        'T-UX.8c2/' + vista,
        `${vista}-${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
      );
    }
}
test(
  'kardex con acumulado, cursor, búsqueda y detalle con capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const s = await productosStock(p, 1, '0', '2.000');
      await enEmpresa(p.cuenta.id, async () => {
        for (let n = 1; n <= 52; n++)
          await cliente.query(
            "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,costo_unitario,motivo,clave_idempotencia,ocurrio_en,creado_por) VALUES($1,$2,$3,'entrada',0.001,2.01,$4,$4,now(),$5)",
            [
              p.cuenta.id,
              s.almacen_id,
              s.ids[0],
              'Entrada sintética ' + String(n).padStart(3, '0'),
              p.cuenta.membresia_id,
            ],
          );
        await cliente.query(
          'UPDATE existencia SET cantidad=2.052 WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, s.ids[0]],
        );
      });
      await p.pagina.goto(p.base + '/inventario');
      let inventario = p.pagina.locator('nu-existencias');
      await inventario.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(
        inventario.getByRole('status').filter({ hasText: 'producto encontrado' }),
      ).toHaveText('1 producto encontrado', { timeout: 20000 });
      await inventario
        .locator('cdk-virtual-scroll-viewport')
        .getByRole('link', { name: 'Artículo sintético 000', exact: true })
        .click();
      const panel = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(panel.getByRole('status')).toHaveText('50 movimientos en esta página');
      await expect(
        panel.getByRole('heading', { name: 'Artículo sintético 000', exact: true }),
      ).toBeVisible();
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('3 movimientos en esta página');
      await panel.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('50 movimientos en esta página');
      await capturas(p, 'kardex');
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('3 movimientos en esta página');
      await expect(panel.locator('tbody tr').last()).toContainText('2.052');
      await panel.getByLabel('Buscar en motivos', { exact: true }).fill('Entrada sintética 052');
      await expect(panel.getByRole('status')).toHaveText('1 movimiento en esta página');
      await expect(panel.locator('tbody tr')).toContainText('2.052');
      await panel.locator('tbody tr').getByRole('link', { name: 'Entrada', exact: true }).click();
      const detalle = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(
        detalle.getByRole('heading', { name: 'Detalle del movimiento', exact: true }),
      ).toBeVisible();
      await expect(detalle.locator('dl')).toContainText('Entrada sintética 052');
      await expect(detalle.locator('dl')).toContainText('2.052');
      await capturas(p, 'detalle');
      await detalle.getByRole('link', { name: 'Ver kardex de este producto', exact: true }).click();
      await expect(
        p.pagina
          .locator('nu-kardex')
          .filter({ visible: true })
          .getByRole('heading', { name: 'Kardex del producto', exact: true }),
      ).toBeVisible();
      await p.contexto.setOffline(true);
      await expect(
        p.pagina
          .locator('nu-kardex')
          .filter({ visible: true })
          .getByRole('status')
          .filter({ hasText: 'Historia guardada' }),
      ).toBeVisible();
      const libro = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int total FROM movimiento_inventario WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.equal(libro.rows[0].total, 53);
    } finally {
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador']))
  test('kardex y costos vigentes para ' + rol, { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'dark', rol, 'negocio');
    try {
      const s = await productosStock(p, 1, '0', '0.001');
      await p.pagina.goto(
        p.base + `/inventario/kardex?producto_id=${s.ids[0]}&almacen_id=${s.almacen_id}`,
      );
      const panel = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(panel.getByRole('status')).toHaveText('1 movimiento en esta página');
      await expect(panel.locator('cdk-virtual-scroll-viewport ion-item')).toContainText('0.001');
      await expect(
        panel.locator('cdk-virtual-scroll-viewport').getByText('Costo: $2.01', { exact: true }),
      ).toHaveCount(rol === 'contador' ? 1 : 0);
      await panel
        .locator('cdk-virtual-scroll-viewport')
        .getByRole('link', { name: 'Ajuste', exact: true })
        .click();
      const d = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(d.locator('dl')).toContainText('0.001');
      await expect(d.getByText('Costo unitario', { exact: true })).toHaveCount(
        rol === 'contador' ? 1 : 0,
      );
    } finally {
      await p.cerrar();
    }
  });
