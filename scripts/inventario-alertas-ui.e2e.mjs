import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
test(
  'alertas exactas, negativos sin mínimo, igualdad y consulta sin red',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const s = await productosStock(p, 53, '1.000', '0.001');
      assert.ok(s.ids[0]);
      assert.ok(s.ids[1]);
      await enEmpresa(p.cuenta.id, async () => {
        await cliente.query(
          "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,motivo,clave_idempotencia,creado_por,ocurrio_en) VALUES($1,$2,$3,'ajuste',-0.002,'Negativo sintético','alerta-negativa',$5,now()),($1,$2,$4,'ajuste',0.999,'Igualdad sintética','alerta-igualdad',$5,now())",
          [p.cuenta.id, s.almacen_id, s.ids[0], s.ids[1], p.cuenta.membresia_id],
        );
        await cliente.query('UPDATE producto SET stock_minimo=NULL WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          s.ids[0],
        ]);
        await cliente.query(
          'UPDATE existencia SET cantidad=-0.001 WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, s.ids[0]],
        );
        await cliente.query(
          'UPDATE existencia SET cantidad=1.000 WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, s.ids[1]],
        );
      });
      await p.pagina.goto(p.base + '/inventario');
      const panel = p.pagina.locator('nu-existencias');
      await panel.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(
        panel.getByRole('status').filter({ hasText: 'productos encontrados' }),
      ).toHaveText('53 productos encontrados', { timeout: 20000 });
      await panel.locator('ion-segment-button[value="alertas"]').click();
      await expect(
        panel.getByRole('status').filter({ hasText: 'productos encontrados' }),
      ).toHaveText('52 productos encontrados');
      await expect(
        panel.getByRole('list', { name: 'Galería de existencias' }).getByRole('listitem').first(),
      ).toContainText('Existencia negativa');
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
            'T7.5c',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel.locator('ion-segment-button[value=lista]').click();
      await panel.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(panel.locator('tbody tr')).toHaveCount(2);
      await panel.getByLabel('Buscar productos', { exact: true }).fill('SINT-001');
      await expect(
        panel.getByText('No hay productos con esa búsqueda.', { exact: true }),
      ).toBeVisible();
      await panel.getByRole('button', { name: 'Quitar filtros', exact: true }).click();
      await p.contexto.setOffline(true);
      await panel.getByLabel('Buscar productos', { exact: true }).fill('SINT-000');
      await expect(panel.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
        '1 producto encontrado',
      );
      await expect(panel.locator('tbody tr')).toContainText('-0.001');
      await expect(panel.locator('tbody tr')).toContainText('Sin definir');
      await revisarPago(p.pagina, 'nu-existencias', 'T7.5c');
    } finally {
      await p.cerrar();
    }
  },
);
