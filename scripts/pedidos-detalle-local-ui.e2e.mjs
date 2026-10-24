import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'el detalle abre sin red y adopta confirmación, surtido y conversión oficiales',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */ const errores = [];
    let lecturas = 0;
    p.pagina.on('pageerror', (e) => errores.push(e.message));
    p.pagina.on('request', (r) => {
      if (r.method() === 'GET' && new URL(r.url()).pathname.startsWith('/api/v1/pedidos/'))
        lecturas++;
    });
    try {
      const id = await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        const pedido = await cliente.query(
          "INSERT INTO pedido(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_pedido,subtotal,impuestos_total,total) VALUES($1,$2,$3,$3,'PED-000042','2026-10-23',15.02,2.40,17.42) RETURNING id",
          [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO pedido_partida(empresa_id,pedido_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético','servicio',1.500,10.01,false,0,0.16,15.02,2.40,17.42)",
          [p.cuenta.id, pedido.rows[0].id],
        );
        return pedido.rows[0].id;
      });
      await p.pagina.goto(p.base + '/ventas/pedidos');
      await expect(p.pagina.locator('nu-pedidos-lista').getByRole('status')).toHaveText(
        '1 pedido en esta página',
      );
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      await p.pagina.locator('ion-item').filter({ hasText: 'PED-000042', visible: true }).click();
      const detalle = p.pagina.locator('nu-pedido').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'PED-000042', exact: true })).toBeVisible();
      await expect(
        detalle.getByRole('button', { name: 'Confirmar pedido', exact: true }),
      ).toBeDisabled();
      assert.equal(lecturas, 0);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.setViewportSize({ width, height });
          await revisar(
            p.pagina,
            'nu-pedido',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
            'T6.3i16',
          );
        }
      await p.contexto.setOffline(false);
      await detalle.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await detalle.getByRole('button', { name: 'Confirmar pedido', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Confirmar pedido', exact: true })
        .click();
      await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('confirmado');
      await detalle
        .getByLabel('Cantidad a surtir: Servicio sintético', { exact: true })
        .fill('0.125');
      await detalle.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await p.pagina.waitForLoadState('networkidle');
      await expect(
        detalle.getByLabel('Cantidad a surtir: Servicio sintético', { exact: true }),
      ).toHaveValue('0.125');
      await detalle.getByRole('button', { name: 'Revisar surtido', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Registrar surtido', exact: true })
        .click();
      await expect(detalle.locator('nu-estado-etiqueta')).toHaveText('parcial');
      await expect(detalle.getByText(/Pendiente 1.375/)).toBeVisible();
      assert.equal(lecturas, 0);
      await detalle.getByRole('button', { name: 'Crear nota de venta', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Crear nota de venta', exact: true })
        .click();
      await expect(p.pagina).toHaveURL(/\/ventas\/notas-venta\/[0-9a-f-]+$/);
      const oficial = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT p.version,n.id FROM pedido p JOIN nota_venta n ON n.empresa_id=p.empresa_id AND n.pedido_id=p.id WHERE p.empresa_id=$1 AND p.id=$2',
          [p.cuenta.id, id],
        ),
      );
      assert.equal(oficial.rowCount, 1);
      await p.pagina.goto(`${p.base}/ventas/pedidos/${id}`);
      await expect(
        detalle.getByRole('link', { name: 'Consultar nota de venta', exact: true }),
      ).toBeVisible();
      assert.equal(lecturas, 1);
      assert.deepEqual(errores, []);
    } finally {
      await p.cerrar();
    }
  },
);
