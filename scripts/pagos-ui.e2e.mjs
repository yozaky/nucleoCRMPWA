import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {number} cantidad */
export async function sembrarPagos(p, cantidad = 1) {
  return enEmpresa(p.cuenta.id, async () => {
    const c = await cliente.query(
      "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
      [p.cuenta.id, p.cuenta.membresia_id],
    );
    const pagos = await cliente.query(
      "INSERT INTO pago(empresa_id,cliente_id,folio_recibo,metodo_clave,fecha_pago,monto,referencia,clave_idempotencia,solicitud_hash,creado_por,registrado_por) SELECT $1,$2,'REC-'||lpad(n::text,6,'0'),'efectivo','2026-10-24',10.01,'Referencia sintética',uuidv7()::text,repeat('a',64),$3,$3 FROM generate_series(1,$4::int)n RETURNING id",
      [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id, cantidad],
    );
    return {
      cliente_id: /** @type {string} */ (c.rows[0].id),
      pago_id: /** @type {string} */ (pagos.rows[0].id),
    };
  });
}
test(
  'lista y detalle de pagos con filtros, cursor, cancelación y seis capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */ const errores = [];
    p.pagina.on('pageerror', (e) => errores.push(e.message));
    try {
      await sembrarPagos(p, 51);
      await p.pagina.goto(p.base + '/cobranza/pagos');
      const lista = p.pagina.locator('nu-pagos').filter({ visible: true });
      await expect(
        lista.getByRole('heading', { name: 'Historial de cobros', exact: true }),
      ).toBeVisible();
      await expect(p.pagina).toHaveTitle('Historial de cobros | Núcleo');
      await expect(lista.getByRole('status')).toHaveText('50 cobros en esta página');
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('1 cobro en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('50 cobros en esta página');
      await lista.getByLabel('Buscar cobros', { exact: true }).fill('000051');
      await expect(lista.getByRole('status')).toHaveText('1 cobro en esta página');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await expect(lista.locator('table')).toHaveCount(width < 768 ? 0 : 1);
          await expect(lista.locator('.movil')).toHaveCount(width < 768 ? 1 : 0);
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.evaluate(() =>
            Promise.all(
              globalThis.document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished.catch(() => {})),
            ),
          );
          await revisarCatalogo(
            p.pagina,
            'nu-pagos',
            'T-UX.8c1/historial',
            `historial-${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      await lista.getByRole('link', { name: 'REC-000051', exact: true }).click();
      const detalle = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(detalle.getByRole('heading', { name: 'REC-000051', exact: true })).toBeVisible();
      await expect(p.pagina).toHaveTitle('Detalle del cobro | Núcleo');
      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarCatalogo(
            p.pagina,
            'nu-pago',
            'T-UX.7a3',
            `detalle-${tema}-${width}x${height}`,
          );
        }
      }
      await expect(detalle.getByText('$10.01', { exact: true })).toHaveCount(2);
      await detalle
        .getByRole('textbox', { name: 'Motivo de cancelación', exact: true })
        .fill('Recibo sintético devuelto');
      await detalle.getByRole('button', { name: 'Cancelar cobro', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Cancelar cobro', exact: true })
        .click();
      await expect(detalle.getByText('Cancelado', { exact: true })).toBeVisible();
      await expect(
        detalle.getByText('Motivo: Recibo sintético devuelto', { exact: true }),
      ).toBeVisible();
      await revisarCatalogo(p.pagina, 'nu-pago', 'T-UX.7a3', 'detalle-cancelado-1280x800');
      assert.deepEqual(errores, []);
    } finally {
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['caja_almacen', 'contador']))
  test(rol + ' consulta pagos sin acción de cancelación', { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'dark', rol, 'negocio');
    try {
      const d = await sembrarPagos(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/' + d.pago_id);
      const panel = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(panel.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Cancelar cobro', exact: true })).toHaveCount(
        0,
      );
    } finally {
      await p.cerrar();
    }
  });
