import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';

test(
  'Cotizaciones, pedidos y notas montan una sola vista y conservan el orden',
  { timeout: 150000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await enEmpresa(p.cuenta.id, async () => {
        const clienteVenta = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético para ventas',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        const parametros = [p.cuenta.id, clienteVenta.rows[0].id, p.cuenta.membresia_id];
        await cliente.query(
          "INSERT INTO cotizacion(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_emision) VALUES($1,$2,$3,$3,'COT-000001',current_date)",
          parametros,
        );
        await cliente.query(
          "INSERT INTO pedido(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_pedido,subtotal,impuestos_total,total) VALUES($1,$2,$3,$3,'PED-000001',current_date,10,1.60,11.60)",
          parametros,
        );
        await cliente.query(
          "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_emision,subtotal,impuestos_total,total) VALUES($1,$2,$3,$3,'NV-000001',current_date,10,1.60,11.60)",
          parametros,
        );
        for (const tabla of ['pedido', 'nota_venta'])
          await cliente.query(
            `INSERT INTO ${tabla}_partida(empresa_id,${tabla}_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida)
            SELECT empresa_id,id,0,'Servicio sintético','servicio',1,10,false,0,0.16,10,1.60,11.60 FROM ${tabla} WHERE empresa_id=$1`,
            [p.cuenta.id],
          );
      });
      for (const [ruta, selector, folio] of /** @type {const} */ ([
        ['cotizaciones', 'nu-cotizaciones-lista', 'COT-000001'],
        ['pedidos', 'nu-pedidos-lista', 'PED-000001'],
        ['notas-venta', 'nu-notas-venta-lista', 'NV-000001'],
      ])) {
        await p.pagina.goto(p.base + '/ventas/' + ruta);
        await p.pagina
          .locator('nu-' + ruta)
          .getByRole('button', { name: 'Sincronizar', exact: true })
          .click();
        const vista = p.pagina.locator(selector).filter({ visible: true });
        await expect(vista.getByRole('status')).toHaveText(/^\s*1 /, { timeout: 20000 });
        await expect(vista.getByText(folio, { exact: true })).toBeVisible();
        for (const cerrar of await p.pagina
          .locator('ion-toast')
          .getByRole('button', { name: 'Cerrar' })
          .all()) {
          if (await cerrar.isVisible()) await cerrar.click();
        }
        for (const tema of /** @type {const} */ (['light', 'dark']))
          for (const [width, height] of /** @type {const} */ ([
            [375, 812],
            [768, 1024],
            [1280, 800],
          ])) {
            await p.pagina.setViewportSize({ width, height });
            await p.pagina.emulateMedia({ colorScheme: tema });
            await expect(vista.locator('.movil')).toHaveCount(width < 768 ? 1 : 0);
            await expect(vista.locator('table')).toHaveCount(width < 768 ? 0 : 1);
            await expect(vista.getByText(folio, { exact: true })).toBeVisible();
            await revisarPago(p.pagina, selector, 'T-UX.8b/' + ruta, `${width}-${tema}`);
          }
        const total = vista.getByRole('columnheader', { name: 'Total', exact: true });
        await total.getByRole('button').click();
        await expect(total).toHaveAttribute('aria-sort', 'ascending');
        await p.pagina.setViewportSize({ width: 375, height: 812 });
        await expect(vista.locator('table')).toHaveCount(0);
        await p.pagina.setViewportSize({ width: 768, height: 1024 });
        await expect(total).toHaveAttribute('aria-sort', 'ascending');
      }
    } finally {
      await p.cerrar();
    }
  },
);
