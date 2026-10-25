import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function original(p) {
  const s = await productosStock(p, 1, '0', '2.001');
  await p.pagina.goto(p.base + '/inventario');
  const lista = p.pagina.locator('nu-existencias');
  await lista.getByRole('button', { name: 'Actualizar existencias', exact: true }).click();
  await expect(lista.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
    '1 producto encontrado',
    { timeout: 20000 },
  );
  const r = await enEmpresa(p.cuenta.id, () =>
      cliente.query('SELECT id FROM movimiento_inventario WHERE empresa_id=$1 AND producto_id=$2', [
        p.cuenta.id,
        s.ids[0],
      ]),
    ),
    id = String(r.rows[0].id);
  await p.pagina.goto(p.base + '/inventario/movimientos/' + id);
  await p.pagina
    .locator('nu-kardex')
    .getByRole('link', { name: 'Preparar reverso', exact: true })
    .click();
  const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
  await expect(f.getByRole('button', { name: 'Revisar reverso', exact: true })).toBeEnabled();
  await f
    .getByRole('textbox', { name: 'Motivo', exact: true })
    .fill('Corrección sintética del movimiento');
  return { f, id, s };
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} selector @param {string} vista */
async function capturas(p, selector, vista) {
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
        selector,
        'T7.5h',
        `${vista}-${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
      );
    }
}
test(
  'reverso con confirmación explícita, original inmutable y doce capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const { f, id } = await original(p);
      await capturas(p, 'nu-movimiento-formulario', 'formulario');
      await f.getByRole('button', { name: 'Revisar reverso', exact: true }).click();
      const modal = p.pagina.locator('ion-modal').filter({ visible: true });
      await expect(
        modal.getByRole('button', { name: 'Registrar reverso', exact: true }),
      ).toBeVisible();
      await expect(modal).toContainText('-2.001');
      const antes = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int total FROM movimiento_inventario WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.equal(antes.rows[0].total, 1);
      await capturas(p, 'ion-modal', 'confirmacion');
      await modal.getByRole('button', { name: 'Registrar reverso', exact: true }).click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      const libro = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT id,cantidad::text,revierte_a FROM movimiento_inventario WHERE empresa_id=$1 ORDER BY id',
          [p.cuenta.id],
        ),
      );
      assert.equal(libro.rows.length, 2);
      assert.deepEqual(libro.rows[0], { id, cantidad: '2.001', revierte_a: null });
      assert.equal(libro.rows[1].cantidad, '-2.001');
      assert.equal(libro.rows[1].revierte_a, id);
      await f.getByRole('link', { name: 'Ver movimiento registrado', exact: true }).click();
      const d = p.pagina.locator('nu-kardex').filter({ visible: true });
      await expect(
        d.getByRole('link', { name: 'Ver movimiento original', exact: true }),
      ).toHaveAttribute('href', '/inventario/movimientos/' + id);
      await expect(d.locator('dl')).toContainText('Reverso');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'caja recupera un reverso tras perder la respuesta y recargar sin repetirlo',
  { timeout: 120000 },
  async () => {
    let cortar = false;
    const p = await abrirCatalogo(375, 812, 'dark', 'caja_almacen', 'negocio', {
      cortarRespuestaApi: (ruta, codigo) => {
        if (ruta.endsWith('/inventario/reversos') && codigo === 201) {
          cortar = true;
          return true;
        }
        return cortar && ruta.endsWith('/inventario/comprobar') && codigo === 200;
      },
    });
    try {
      const { f, id } = await original(p);
      await f.getByRole('button', { name: 'Revisar reverso', exact: true }).click();
      await p.pagina
        .locator('ion-modal')
        .getByRole('button', { name: 'Registrar reverso', exact: true })
        .click();
      await expect(f.getByRole('alert')).toBeVisible();
      await p.pagina.reload();
      const recuperado = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
      await expect(
        recuperado.getByRole('button', { name: 'Comprobar registro', exact: true }),
      ).toBeVisible();
      cortar = false;
      await recuperado.getByRole('button', { name: 'Comprobar registro', exact: true }).click();
      await expect(recuperado.getByRole('status')).toHaveText('Movimiento registrado.');
      await expect(recuperado.getByText('Costo unitario', { exact: true })).toHaveCount(0);
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT count(*)::int total FROM movimiento_inventario WHERE empresa_id=$1 AND revierte_a=$2',
          [p.cuenta.id, id],
        ),
      );
      assert.equal(r.rows[0].total, 1);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'un movimiento de venta remite a la nota y bloquea el formulario de reverso',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const s = await productosStock(p, 1, '0', '2.001');
      const venta = await enEmpresa(p.cuenta.id, async () => {
        const c = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente sintético',$2) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        );
        const n = await cliente.query(
          "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,almacen_id,folio,fecha_emision,subtotal,total,creado_por) VALUES($1,$2,$3,$4,'NV-000001','2026-10-25',10.01,10.01,$3) RETURNING id",
          [p.cuenta.id, c.rows[0].id, p.cuenta.membresia_id, s.almacen_id],
        );
        const partida = await cliente.query(
          "INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,producto_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,exento,importe,impuesto_monto,total_partida,creado_por) VALUES($1,$2,$3,0,'Artículo sintético','Pieza',1,10.01,false,0,0,true,10.01,0,10.01,$4) RETURNING id",
          [p.cuenta.id, n.rows[0].id, s.ids[0], p.cuenta.membresia_id],
        );
        await cliente.query(
          "UPDATE nota_venta SET estado='emitida',fecha_vencimiento=fecha_emision,saldo=total,clave_emision='venta-sintetica',version_emision=version,emitida_en=now() WHERE empresa_id=$1 AND id=$2",
          [p.cuenta.id, n.rows[0].id],
        );
        const m = await cliente.query(
          "INSERT INTO movimiento_inventario(empresa_id,almacen_id,producto_id,tipo,cantidad,motivo,clave_idempotencia,ref_tipo,ref_id,ref_partida_id,ocurrio_en,creado_por) VALUES($1,$2,$3,'salida',-1,'Venta sintética','venta-sintetica','nota_venta',$4,$5,now(),$6) RETURNING id",
          [
            p.cuenta.id,
            s.almacen_id,
            s.ids[0],
            n.rows[0].id,
            partida.rows[0].id,
            p.cuenta.membresia_id,
          ],
        );
        await cliente.query(
          'UPDATE existencia SET cantidad=1.001 WHERE empresa_id=$1 AND producto_id=$2',
          [p.cuenta.id, s.ids[0]],
        );
        return { id: String(m.rows[0].id), nota: String(n.rows[0].id) };
      });
      await p.pagina.goto(p.base + '/inventario/movimientos/' + venta.id);
      const d = p.pagina.locator('nu-kardex');
      await expect(d.getByRole('link', { name: 'Ver nota de venta', exact: true })).toHaveAttribute(
        'href',
        '/ventas/notas-venta/' + venta.nota,
      );
      await expect(d.getByRole('link', { name: 'Preparar reverso', exact: true })).toHaveCount(0);
      await p.pagina.goto(
        p.base + '/inventario/movimientos/nuevo?tipo=reverso&movimiento_id=' + venta.id,
      );
      const f = p.pagina.locator('nu-movimiento-formulario');
      await expect(f.getByRole('alert')).toContainText('pertenece a una venta');
      await expect(f.getByRole('button', { name: 'Revisar reverso', exact: true })).toHaveCount(0);
      await revisarPago(p.pagina, 'nu-movimiento-formulario', 'T7.5h');
    } finally {
      await p.cerrar();
    }
  },
);
