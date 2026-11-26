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
            t = db.transaction('pedido', 'readonly'),
            c = t.objectStore('pedido').count();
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
  'la lista pagina y filtra cincuenta y dos pedidos descargados sin red ni lecturas REST',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */ const errores = [];
    p.pagina.on('pageerror', (e) => errores.push(e.message));
    let lecturas = 0;
    p.pagina.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/v1/pedidos')) lecturas++;
    });
    try {
      await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería sintética',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO pedido(empresa_id,cliente_id,vendedor_id,creado_por,folio,fecha_pedido,subtotal,impuestos_total,total) SELECT $1,$2,$3,$3,'PED-' || lpad(n::text,6,'0'),'2026-10-23',10,1.60,11.60 FROM generate_series(1,52) n",
          [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO pedido_partida(empresa_id,pedido_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,importe,impuesto_monto,total_partida) SELECT empresa_id,id,0,'Servicio sintético','servicio',1,10,false,0,0.16,10,1.60,11.60 FROM pedido WHERE empresa_id=$1",
          [p.cuenta.id],
        );
      });
      await p.pagina.goto(p.base + '/ventas/pedidos');
      const lista = p.pagina.locator('nu-pedidos-lista').filter({ visible: true });
      await expect.poll(() => contar(p.pagina), { timeout: 30000 }).toBe(52);
      await expect(lista.getByRole('status')).toHaveText('50 pedidos en esta página');
      await p.contexto.setOffline(true);
      await lista.getByRole('button', { name: 'Siguiente', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('2 pedidos en esta página');
      await lista.getByRole('button', { name: 'Anterior', exact: true }).click();
      await expect(lista.getByRole('status')).toHaveText('50 pedidos en esta página');
      await p.pagina.getByLabel('Buscar pedidos', { exact: true }).fill('000052');
      await expect(lista.getByRole('status')).toHaveText('1 pedido en esta página');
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
            'nu-pedidos',
            'T6.3i15',
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      await p.pagina
        .getByLabel('Buscar pedidos', { exact: true })
        .fill('Sin coincidencia sintética');
      await expect(lista.getByRole('status')).toHaveText('0 pedidos en esta página');
      assert.equal(lecturas, 0);
      assert.deepEqual(errores, []);
    } finally {
      await p.cerrar();
    }
  },
);

for (const rol of /** @type {const} */ (['contador', 'caja_almacen']))
  test('la lista respeta el acceso vigente de ' + rol, { timeout: 120000 }, async () => {
    const p = await abrirCatalogo(1280, 800, 'dark', rol, 'negocio');
    try {
      await p.pagina.goto(p.base + '/ventas/pedidos');
      if (rol === 'caja_almacen') await expect(p.pagina).toHaveURL(/\/sin-acceso/);
      else {
        await expect(p.pagina.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
        await expect(
          p.pagina.getByRole('button', { name: 'Nuevo pedido', exact: true }),
        ).toHaveCount(0);
      }
    } finally {
      await p.cerrar();
    }
  });
