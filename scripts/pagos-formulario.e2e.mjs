import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { pagoDetalleSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} c */
async function abrir(p, c) {
  await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
  const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
  await expect(f.getByRole('textbox', { name: 'Monto del pago', exact: true })).toBeEnabled();
  await expect(f.getByRole('textbox', { name: 'Abono a NV-000003', exact: true })).toBeVisible();
  return f;
}
test(
  'captura en línea aplica a varias notas y conserva saldo a favor; seis capturas y axe',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      const c = await sembrarCuenta(p),
        f = await abrir(p, c);
      await f.getByRole('textbox', { name: 'Monto del pago', exact: true }).fill('40.04');
      await f.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
      await expect(f.getByRole('textbox', { name: 'Abono a NV-000001', exact: true })).toHaveValue(
        '10.01',
      );
      await expect(f.getByRole('textbox', { name: 'Abono a NV-000002', exact: true })).toHaveValue(
        '20.02',
      );
      await f.getByRole('textbox', { name: 'Abono a NV-000003', exact: true }).fill('');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.evaluate(() =>
            Promise.all(
              globalThis.document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished.catch(() => {})),
            ),
          );
          await revisarPago(
            p.pagina,
            'nu-pago-formulario',
            'T7.1k',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      const respuesta = p.pagina.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/v1/pagos' && r.request().method() === 'POST',
      );
      await f.getByRole('button', { name: 'Registrar pago', exact: true }).click();
      const r = await respuesta;
      assert.equal(r.status(), 201, await r.text());
      const d = pagoDetalleSchema.parse(await r.json());
      assert.equal(d.aplicaciones.length, 2);
      assert.equal(d.pago.sin_aplicar, '10.01');
      await expect(
        p.pagina
          .locator('nu-pago')
          .filter({ visible: true })
          .getByRole('heading', { name: 'REC-000001', exact: true }),
      ).toBeVisible();
      const saldo = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT saldo_cache::text saldo FROM cliente WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          c,
        ]),
      );
      assert.equal(saldo.rows[0].saldo, '20.02');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'respuesta perdida y recarga recuperan captura y misma clave sin duplicar el pago',
  { timeout: 180000 },
  async () => {
    let cortar = true;
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio', {
      cortarRespuestaApi: (ruta, codigo) => cortar && ruta === '/api/v1/pagos' && codigo === 201,
    });
    const claves = new Set();
    p.pagina.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/v1/pagos' && r.method() === 'POST')
        claves.add(r.headers()['idempotency-key']);
    });
    try {
      const c = await sembrarCuenta(p),
        f = await abrir(p, c);
      await f.getByRole('textbox', { name: 'Monto del pago', exact: true }).fill('10.01');
      await f.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
      await f.getByRole('button', { name: 'Registrar pago', exact: true }).click();
      await expect(f.getByRole('alert')).toBeVisible({ timeout: 25000 });
      await expect(
        f.getByRole('button', { name: 'Comprobar el mismo pago', exact: true }),
      ).toBeEnabled();
      await p.pagina.reload();
      const restaurado = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await expect(
        restaurado.getByRole('textbox', { name: 'Monto del pago', exact: true }),
      ).toHaveValue('10.01');
      await expect(
        restaurado.getByRole('textbox', { name: 'Monto del pago', exact: true }),
      ).toBeDisabled();
      cortar = false;
      await restaurado
        .getByRole('button', { name: 'Comprobar el mismo pago', exact: true })
        .click();
      await expect(
        p.pagina
          .locator('nu-pago')
          .filter({ visible: true })
          .getByRole('heading', { name: 'REC-000001', exact: true }),
      ).toBeVisible();
      assert.equal(claves.size, 1);
      const n = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int n FROM pago WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(n.rows[0].n, 1);
    } finally {
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['caja_almacen', 'contador']))
  test('el formulario respeta el permiso de ' + rol, { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'light', rol, 'negocio');
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
      if (rol === 'contador') {
        await expect(p.pagina.locator('nu-sin-acceso').filter({ visible: true })).toBeVisible();
      } else {
        const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
        await expect(f.getByRole('textbox', { name: 'Monto del pago', exact: true })).toBeEnabled();
        await f.getByRole('textbox', { name: 'Monto del pago', exact: true }).fill('5.01');
        await f.getByRole('button', { name: 'Registrar pago', exact: true }).click();
        await expect(
          p.pagina
            .locator('nu-pago')
            .filter({ visible: true })
            .getByRole('heading', { name: 'REC-000001', exact: true }),
        ).toBeVisible();
      }
    } finally {
      await p.cerrar();
    }
  });
