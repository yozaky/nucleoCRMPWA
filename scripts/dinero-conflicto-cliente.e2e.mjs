import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { capturarVentaCobro } from './ui-venta-cobro-prueba.mjs';
import { syncPushEntradaSchema } from '../packages/shared/dist/index.js';
import { revisar } from './ui-cotizaciones-prueba.mjs';
test(
  'un cambio de cliente en otro dispositivo queda como conflicto y bloquea el cobro',
  { timeout: 180000 },
  async () => {
    let empresa = '',
      membresia = '',
      cambiado = false;
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio', {
      serviceWorkers: 'allow',
      cortarRespuestaApi: async (ruta, codigo, datos) => {
        if (ruta !== '/api/v1/sync/push' || codigo !== 200 || cambiado) return false;
        const op = syncPushEntradaSchema
          .parse(datos)
          .operaciones.find((o) => o.tipo === 'nota_venta.crear');
        if (!op) return false;
        await enEmpresa(empresa, async () => {
          const c = await cliente.query(
            "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente alterno sintético',$2) RETURNING id",
            [empresa, membresia],
          );
          await cliente.query('UPDATE nota_venta SET cliente_id=$3 WHERE empresa_id=$1 AND id=$2', [
            empresa,
            op.entidad_id,
            c.rows[0].id,
          ]);
        });
        cambiado = true;
        return false;
      },
    });
    empresa = p.cuenta.id;
    membresia = p.cuenta.membresia_id;
    try {
      const s = await capturarVentaCobro(p);
      await p.contexto.setOffline(false);
      await p.pagina
        .locator('nu-pago')
        .getByRole('button', { name: 'Actualizar cobro', exact: true })
        .click();
      await expect(p.pagina.locator('nu-pago').getByRole('status')).toContainText(
        'Pendiente por revisar',
        { timeout: 30000 },
      );
      await p.pagina
        .locator('nu-pago')
        .getByRole('link', { name: 'Revisar cambios pendientes', exact: true })
        .click();
      const revision = p.pagina.locator('nu-revision-sync').filter({ visible: true });
      await expect(
        revision
          .getByText(
            'El registro cambió en otro dispositivo. Se conserva la copia del servidor y tu propuesta.',
            { exact: true },
          )
          .filter({ visible: true }),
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
            'T7.6n',
          );
        }
      const r = await enEmpresa(empresa, () =>
        cliente.query(
          "SELECT (SELECT count(*)::int FROM pago WHERE empresa_id=$1)pagos,(SELECT estado FROM nota_venta WHERE empresa_id=$1 AND id=$2)estado,(SELECT resultado FROM operacion_sync WHERE empresa_id=$1 AND entidad_id=$2 AND tipo='nota_venta.emitir')resultado",
          [empresa, s.nota_id],
        ),
      );
      assert.deepEqual(r.rows, [{ pagos: 0, estado: 'borrador', resultado: 'conflicto' }]);
      assert.equal(cambiado, true);
    } finally {
      await p.cerrar();
    }
  },
);
