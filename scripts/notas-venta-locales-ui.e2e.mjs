import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';

/** @param {import('@playwright/test').Page} pagina */
async function contar(pagina) {
  return pagina.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const solicitud = globalThis.indexedDB.open('nu-datos');
        solicitud.onerror = () => reject(solicitud.error);
        solicitud.onsuccess = () => {
          const db = solicitud.result,
            t = db.transaction('nota_venta', 'readonly'),
            c = t.objectStore('nota_venta').count();
          t.oncomplete = () => {
            db.close();
            resolve(c.result);
          };
          t.onerror = () => {
            db.close();
            reject(t.error);
          };
        };
      }),
  );
}

test(
  'la lista pagina y filtra cincuenta y dos notas descargadas sin red ni lecturas REST',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */ const errores = [];
    p.pagina.on('pageerror', (e) => errores.push(e.message));
    let lecturas = 0;
    p.pagina.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/v1/notas-venta')) lecturas++;
    });
    try {
      await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_emision,subtotal,impuestos_total,total) SELECT $1,$2,$3,$3,'NV-' || lpad(n::text,6,'0'),'2026-10-23',10,1.60,11.60 FROM generate_series(1,52) n",
          [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) SELECT empresa_id,id,0,'Servicio sintético','servicio',1,10,false,0,0.16,10,1.60,11.60 FROM nota_venta WHERE empresa_id=$1",
          [p.cuenta.id],
        );
      });
      await p.pagina.goto(p.base + '/ventas/notas-venta');
      const lista = p.pagina.locator('nu-notas-venta-lista').filter({ visible: true });
      await expect.poll(() => contar(p.pagina), { timeout: 30000 }).toBe(52);
      await expect(lista.getByRole('status')).toHaveText('50 notas de venta en esta página');
      await p.contexto.setOffline(true);
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('2 notas de venta en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('50 notas de venta en esta página');
      await p.pagina.getByLabel('Buscar notas de venta', { exact: true }).fill('000052');
      await expect(lista.getByRole('status')).toHaveText('1 nota de venta en esta página');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.evaluate(async () => {
            await new Promise((r) =>
              globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r)),
            );
            await Promise.all(
              globalThis.document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished.catch(() => {})),
            );
          });
          await revisarCatalogo(
            p.pagina,
            'nu-notas-venta',
            'T6.6s5b',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      await p.pagina
        .getByLabel('Buscar notas de venta', { exact: true })
        .fill('Sin coincidencia sintética');
      await expect(lista.getByRole('status')).toHaveText('0 notas de venta en esta página');
      assert.equal(lecturas, 0);
      assert.deepEqual(errores, []);
    } finally {
      await p.cerrar();
    }
  },
);

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test('la lista local permite consulta vigente de ' + rol, { timeout: 120000 }, async () => {
    const p = await abrirCatalogo(1280, 800, 'dark', rol, 'negocio');
    try {
      await p.pagina.goto(p.base + '/ventas/notas-venta');
      await expect(
        p.pagina.getByRole('heading', { name: 'Notas de venta', exact: true }),
      ).toBeVisible();
      await expect(
        p.pagina.getByRole('button', { name: 'Nueva nota de venta', exact: true }),
      ).toHaveCount(rol === 'contador' ? 0 : 1);
    } finally {
      await p.cerrar();
    }
  });
