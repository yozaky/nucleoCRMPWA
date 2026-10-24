import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'el detalle de nota abre sin red y adopta emisión y cancelación oficiales',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */ const errores = [];
    let lecturas = 0;
    p.pagina.on('pageerror', (e) => errores.push(e.message));
    p.pagina.on('request', (r) => {
      if (r.method() === 'GET' && new URL(r.url()).pathname.startsWith('/api/v1/notas-venta/'))
        lecturas++;
    });
    try {
      const id = await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        const nota = await cliente.query(
          "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_emision,subtotal,impuestos_total,total) VALUES($1,$2,$3,$3,'NV-000042','2026-10-23',15.02,2.40,17.42) RETURNING id",
          [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) VALUES($1,$2,0,'Servicio sintético','servicio',1.500,10.01,false,0,0.16,15.02,2.40,17.42)",
          [p.cuenta.id, nota.rows[0].id],
        );
        return nota.rows[0].id;
      });
      await p.pagina.goto(p.base + '/ventas/notas-venta');
      await expect(p.pagina.locator('nu-notas-venta-lista').getByRole('status')).toHaveText(
        '1 nota de venta en esta página',
      );
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      await p.pagina.locator('ion-item').filter({ hasText: 'NV-000042', visible: true }).click();
      const detalle = p.pagina.locator('nu-nota-venta').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'NV-000042', exact: true })).toBeVisible();
      await expect(
        detalle.getByRole('button', { name: 'Emitir nota de venta', exact: true }),
      ).toHaveCount(0);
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
            'nu-nota-venta',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
            'T6.6s6a',
          );
        }
      await p.contexto.setOffline(false);
      await detalle.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await detalle.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Emitir nota de venta', exact: true })
        .click();
      await expect(detalle.locator('nu-estado-etiqueta')).toHaveText(['emitida', 'vencida']);
      await p.pagina.waitForLoadState('networkidle');
      assert.deepEqual(await detalle.getByRole('alert').allTextContents(), []);
      assert.equal(lecturas, 0);
      await detalle
        .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
        .fill('Cancelación sintética');
      await detalle.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await p.pagina.waitForLoadState('networkidle');
      await expect(
        detalle.getByRole('textbox', { name: 'Motivo de cancelación', exact: true }),
      ).toHaveValue('Cancelación sintética');
      await detalle.getByRole('button', { name: 'Cancelar nota de venta', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancelar nota de venta', exact: true })
        .click();
      await expect(
        detalle.locator('nu-nota-venta-detalle > header > nu-estado-etiqueta'),
      ).toHaveText('cancelada');
      const oficial = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT estado,saldo::text FROM nota_venta WHERE id=$1', [id]),
      );
      assert.deepEqual(oficial.rows, [{ estado: 'cancelada', saldo: '0.00' }]);
      assert.equal(lecturas, 0);
      assert.deepEqual(errores, []);
    } finally {
      await p.cerrar();
    }
  },
);
