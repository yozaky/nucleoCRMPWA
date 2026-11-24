import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';
test(
  'respuesta perdida, bloqueo posterior y corrección recuperan el cobro original',
  { timeout: 180000 },
  async () => {
    let cortar = true;
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      cortarRespuestaApi: (ruta, codigo) => cortar && ruta === '/api/v1/pagos' && codigo === 201,
    });
    /** @type {Set<string>} */ const claves = new Set();
    p.pagina.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/v1/pagos') && r.method() === 'POST') {
        const clave = r.headers()['idempotency-key'];
        assert.ok(clave);
        claves.add(clave);
      }
    });
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
      const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      const monto = f.getByRole('textbox', { name: 'Monto del cobro', exact: true });
      await expect(monto).toBeEnabled();
      await monto.fill('10.01');
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      await expect(f.getByRole('alert')).toBeVisible({ timeout: 25000 });
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE cliente SET bloqueado_en=now() WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          c,
        ]),
      );
      cortar = false;
      await f.getByRole('button', { name: 'Comprobar el mismo cobro', exact: true }).click();
      await expect(
        f.getByRole('button', { name: 'Corregir captura rechazada', exact: true }),
      ).toBeVisible();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE cliente SET bloqueado_en=NULL WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          c,
        ]),
      );
      await f.getByRole('button', { name: 'Corregir captura rechazada', exact: true }).click();
      await expect(monto).toBeEnabled();
      await monto.fill('20.02');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.setViewportSize({ width, height });
          await revisarPago(
            p.pagina,
            'nu-pago-formulario',
            'T7.1l2',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      const detalle = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible();
      await expect(detalle.getByRole('status')).toContainText('Se recuperó un recibo');
      assert.equal(claves.size, 1);
      const resultado = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT count(*)::int cantidad,sum(monto)::text monto FROM pago WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.deepEqual(resultado.rows, [{ cantidad: 1, monto: '10.01' }]);
    } finally {
      await p.cerrar();
    }
  },
);
