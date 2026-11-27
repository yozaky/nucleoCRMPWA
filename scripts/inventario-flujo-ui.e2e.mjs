import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
test(
  'entrada, venta que descuenta y conteo físico comparten existencias e historia',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const s = await productosStock(p);
      assert.ok(s.ids[0]);
      const producto = s.ids[0];
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2)",
          [p.cuenta.id, p.cuenta.membresia_id],
        ),
      );
      await p.pagina.goto(p.base + '/inventario');
      let lista = p.pagina.locator('nu-existencias').filter({ visible: true });
      await lista.getByRole('button', { name: 'Actualizar existencias', exact: true }).click();
      await expect(lista.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
        { timeout: 20000 },
      );
      /** @param {'entrada'|'ajuste'} tipo @param {string} cantidad */
      async function registrar(tipo, cantidad) {
        await p.pagina.goto(
          p.base +
            `/inventario/movimientos/nuevo?producto_id=${producto}&almacen_id=${s.almacen_id}`,
        );
        const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
        await expect(
          f.getByRole('button', { name: 'Registrar movimiento', exact: true }),
        ).toBeEnabled();
        if (tipo === 'ajuste') {
          await f.locator('ion-select[label="Tipo de movimiento"]').click();
          await p.pagina.getByRole('radio', { name: 'Conteo físico', exact: true }).click();
        }
        await f
          .getByLabel(tipo === 'ajuste' ? 'Conteo físico final' : 'Cantidad', { exact: true })
          .fill(cantidad);
        await f
          .getByRole('textbox', { name: 'Motivo', exact: true })
          .fill('Captura integral sintética');
        await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
        if (tipo === 'ajuste') {
          await p.pagina.getByRole('button', { name: 'Registrar conteo', exact: true }).click();
        }
        await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      }
      await registrar('entrada', '5.001');
      await p.pagina.goto(p.base + '/ventas/notas-venta/nueva');
      const f = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
      await expect(
        f.getByRole('heading', { name: 'Nueva nota de venta', exact: true }),
      ).toBeVisible();
      await expect(
        f.locator('ion-select-option').filter({ hasText: 'Papelería sintética' }),
      ).toHaveCount(1);
      await f.locator('ion-select[formControlName="cliente_id"]').click();
      await p.pagina.getByRole('radio', { name: 'Papelería sintética', exact: true }).click();
      await f.getByRole('button', { name: 'Buscar producto', exact: true }).click();
      await p.pagina
        .locator('ion-modal ion-item')
        .filter({ hasText: 'Artículo sintético 000' })
        .click();
      await expect(p.pagina.locator('ion-modal')).not.toBeVisible();
      await f.getByLabel('Cantidad', { exact: true }).fill('1.001');
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const nota = p.pagina.locator('nu-nota-venta').filter({ visible: true });
      await expect(nota.getByRole('heading', { name: /NV-\d{6}/ })).toBeVisible();
      await expect(nota.locator('nu-nota-venta-detalle nu-estado-nota-venta-local')).toBeHidden({
        timeout: 30000,
      });
      await nota.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Emitir nota de venta', exact: true })
        .click();
      await expect(nota.locator('nu-nota-venta-detalle > header > nu-estado-etiqueta')).toHaveText(
        'emitida',
      );
      const venta = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT cantidad::text FROM existencia WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, producto],
        ),
      );
      assert.equal(venta.rows[0].cantidad, '4.000');
      await registrar('ajuste', '3.125');
      const libro = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT tipo,cantidad::text,ref_tipo FROM movimiento_inventario WHERE empresa_id=$1 AND producto_id=$2 ORDER BY id',
          [p.cuenta.id, producto],
        ),
      );
      assert.deepEqual(libro.rows, [
        { tipo: 'entrada', cantidad: '5.001', ref_tipo: null },
        { tipo: 'salida', cantidad: '-1.001', ref_tipo: 'nota_venta' },
        { tipo: 'ajuste', cantidad: '-0.875', ref_tipo: null },
      ]);
      await p.pagina.goto(p.base + '/inventario');
      lista = p.pagina.locator('nu-existencias').filter({ visible: true });
      await lista.getByRole('button', { name: 'Actualizar existencias', exact: true }).click();
      await expect(lista.locator('cdk-virtual-scroll-viewport ion-item').first()).toContainText(
        '3.125',
        { timeout: 20000 },
      );
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          await p.pagina.setViewportSize({ width: width ?? 375, height: height ?? 812 });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-existencias',
            'T7.5j',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
    } finally {
      await p.cerrar();
    }
  },
);
