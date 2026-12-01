import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { esperarColaCrm } from './crm-sin-red-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { abrirCatalogo, cliente, enEmpresa, revisarCatalogo } from './ui-catalogo-prueba.mjs';
import './storage-imagen-prueba.mjs';

/** @param {Parameters<typeof revisarCatalogo>[0]} pagina @param {string} selector @param {string} tarea */
async function revisarTemas(pagina, selector, tarea) {
  for (const tema of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of /** @type {const} */ ([
      [375, 812],
      [768, 1024],
      [1280, 800],
    ])) {
      await pagina.setViewportSize({ width, height });
      await pagina.emulateMedia({ colorScheme: tema });
      await expect(pagina.locator('html')).toHaveAttribute('data-theme', tema);
      const miniatura = pagina
        .locator(selector)
        .locator('nu-miniatura-producto img')
        .filter({ visible: true })
        .first();
      await expect(miniatura).toBeVisible();
      await expect
        .poll(() => miniatura.evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth))
        .toBeGreaterThan(0);
      await revisarCatalogo(pagina, selector, tarea, `${tema}-${width}x${height}`, true);
    }
}

test(
  'cotizar desde una posible venta muestra las fotos y conserva el vínculo',
  { timeout: 150000 },
  async () => {
    const c = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const p = c.pagina;
      const empresa = c.cuenta.id;
      const responsable = c.cuenta.membresia_id;
      const conFoto = 'Caja de cartón';
      const sinFoto = 'Cinta de empaque';
      const titulo = 'Papelería para el nuevo local';
      const { ids } = await productosStock(c, 2);
      const oportunidad = await enEmpresa(empresa, async () => {
        await cliente.query('UPDATE producto SET nombre=$2 WHERE id=$1', [ids[0], conFoto]);
        await cliente.query('UPDATE producto SET nombre=$2 WHERE id=$1', [ids[1], sinFoto]);
        const contacto = await cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería de Ejemplo',$2) RETURNING id",
          [empresa, responsable],
        );
        const filas = await cliente.query(
          "INSERT INTO oportunidad(empresa_id,cliente_id,etapa_id,responsable_id,titulo,monto_estimado) SELECT $1,$2,id,$3,$4,1560.00 FROM pipeline_etapa WHERE empresa_id=$1 AND tipo='abierta' ORDER BY orden LIMIT 1 RETURNING id",
          [empresa, contacto.rows[0].id, responsable, titulo],
        );
        return String(filas.rows[0].id);
      });
      await p.goto(c.base + '/inventario');
      await p.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      await expect(p.getByText('2 productos encontrados', { exact: true })).toBeVisible();
      await p.goto(c.base + '/productos');
      const galeria = p.getByRole('list', { name: 'Galería de productos' });
      await galeria.getByRole('button', { name: `Agregar imagen de ${conFoto}` }).click();
      const foto = await sharp(path.join(RAIZ_REPOSITORIO, 'apps/api/assets/demo/catalogo.jpg'))
        .extract({ left: 2, top: 2, width: 396, height: 396 })
        .jpeg()
        .toBuffer();
      const editor = p.locator('nu-producto-formulario').filter({ visible: true });
      await editor.locator('input[type=file]').setInputFiles({
        name: 'caja.jpg',
        mimeType: 'image/jpeg',
        buffer: foto,
      });
      await editor.getByRole('button', { name: 'Subir imagen', exact: true }).click();
      await expect(galeria.locator('li').filter({ hasText: conFoto }).locator('img')).toBeVisible();

      await p.goto(c.base + '/oportunidades');
      const tablero = p.locator('nu-oportunidades').filter({ visible: true });
      await expect(
        tablero.getByText('Sin productos cotizados', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await tablero.getByRole('link', { name: 'Cotizar productos para ' + titulo }).click();
      const captura = p.locator('nu-cotizacion-formulario').filter({ visible: true });
      await expect(captura.getByText('Posible venta: ' + titulo, { exact: true })).toBeVisible();
      await expect(captura.getByRole('searchbox', { name: 'Cliente', exact: true })).toHaveValue(
        'Papelería de Ejemplo',
      );
      const agregar = captura.getByRole('button', { name: /Agregar producto/ });
      await agregar.click();
      const selector = 'ion-modal[aria-labelledby="titulo-selector-producto"]';
      const modal = p.locator(selector).filter({ visible: true });
      const articulo = (/** @type {string} */ nombre) =>
        modal.locator('ion-item').filter({ hasText: nombre });
      await expect(articulo(conFoto).locator('img')).toBeVisible();
      await expect(
        articulo(sinFoto).locator('nu-miniatura-producto ion-icon[name="cube-outline"]'),
      ).toBeVisible();
      await revisarTemas(p, selector, 'T-UX.13b');
      await articulo(conFoto).click();
      await expect(modal).toHaveCount(0);
      await agregar.click();
      await articulo(sinFoto).click();
      await expect(modal).toHaveCount(0);
      await captura.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(p).toHaveURL(/\/ventas\/cotizaciones\/[0-9a-f-]+$/);
      await esperarColaCrm(p);
      const documentos = await enEmpresa(empresa, () =>
        cliente.query('SELECT oportunidad_id FROM cotizacion WHERE empresa_id=$1', [empresa]),
      );
      assert.equal(documentos.rows.length, 1);
      assert.equal(documentos.rows[0].oportunidad_id, oportunidad);

      await p.goto(c.base + '/oportunidades');
      const articulos = tablero.getByRole('list', { name: 'Productos cotizados' });
      await expect(articulos.getByText(conFoto, { exact: true })).toBeVisible();
      await expect(articulos.locator('img')).toBeVisible();
      await expect(articulos.getByText(sinFoto, { exact: true })).toBeVisible();
      await revisarTemas(p, 'nu-oportunidades', 'T-UX.13c');
      await tablero.getByRole('link', { name: /^Ver (COT-|cotización)/ }).click();
      await expect(p).toHaveURL(/\/ventas\/cotizaciones\/[0-9a-f-]+$/);
    } finally {
      await c.cerrar();
    }
  },
);
