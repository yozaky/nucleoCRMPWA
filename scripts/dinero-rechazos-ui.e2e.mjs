import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { capturarVentaCobro } from './ui-venta-cobro-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';
test(
  'falta de stock queda en revisión y no adelanta el abono dependiente',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio', {
      serviceWorkers: 'allow',
    });
    try {
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
      );
      const s = await capturarVentaCobro(p);
      await p.contexto.setOffline(false);
      await p.pagina
        .locator('nu-pago')
        .filter({ visible: true })
        .getByRole('button', { name: 'Actualizar cobro', exact: true })
        .click();
      await expect
        .poll(
          async () => {
            const r = await enEmpresa(p.cuenta.id, () =>
              cliente.query(
                "SELECT resultado FROM operacion_sync WHERE empresa_id=$1 AND entidad_id=$2 AND tipo='nota_venta.emitir'",
                [p.cuenta.id, s.nota_id],
              ),
            );
            return r.rows[0]?.resultado;
          },
          { timeout: 30000 },
        )
        .toBe('rechazada');
      await expect(p.pagina.locator('nu-pago').getByRole('status')).toContainText(
        'Pendiente por revisar',
      );
      await p.pagina
        .locator('nu-pago')
        .getByRole('link', { name: 'Revisar cambios pendientes', exact: true })
        .click();
      const revision = p.pagina.locator('nu-revision-sync').filter({ visible: true });
      await expect(
        revision.getByText('Emitir nota de venta', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await expect(
        revision.getByRole('button', { name: 'Volver a intentar', exact: true }),
      ).toHaveCount(0);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisar(
            p.pagina,
            'nu-revision-sync',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T7.6l',
          );
        }
      await p.pagina
        .locator('nu-sync')
        .getByRole('button', { name: 'Sincronizar ahora', exact: true })
        .click();
      await p.pagina.waitForLoadState('networkidle');
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT (SELECT count(*)::int FROM pago WHERE empresa_id=$1)pagos,(SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1)movimientos,(SELECT saldo_cache::text FROM cliente WHERE empresa_id=$1 AND id=$2)saldo',
          [p.cuenta.id, s.cliente_id],
        ),
      );
      assert.deepEqual(r.rows, [{ pagos: 0, movimientos: 0, saldo: '0.00' }]);
    } finally {
      await p.cerrar();
    }
  },
);
