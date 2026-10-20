import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import './storage-imagen-prueba.mjs';
const completo = process.argv.includes('--completo');
const imagen = await sharp({
  create: { width: 2048, height: 1536, channels: 3, background: '#b45309' },
})
  .png()
  .toBuffer();
for (const color of /** @type {const} */ (['light', 'dark']))
  for (const [w, h] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(`imagen privada real ${w} ${color}`, { timeout: 120000 }, async () => {
      const c = await abrirCatalogo(w, h, color);
      try {
        const p = c.pagina;
        await p
          .locator('nu-productos')
          .getByRole('link', { name: 'Nuevo producto', exact: true })
          .click();
        const f = p.locator('nu-producto-formulario').filter({ visible: true });
        await f.getByLabel('Nombre', { exact: true }).fill('Producto con imagen');
        if (!completo) {
          await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
          await expect(f.getByRole('status')).toHaveText('Producto guardado.');
        } else {
          await f.getByLabel('SKU', { exact: true }).fill('IMAGEN-001');
          await f.getByLabel('Código de barras', { exact: true }).fill('00001234');
          await f.getByLabel('Precio de venta', { exact: true }).fill('1234.50');
          await f.getByLabel('Costo', { exact: true }).fill('12.34');
          await f.getByLabel('Stock mínimo', { exact: true }).fill('2.125');
          await f.getByRole('switch', { name: 'Controlar inventario', exact: true }).click();
        }
        const i = f.locator('nu-imagen-producto');
        // Observar los blobs reales evita relajar CSP para leer una URL blob mediante fetch.
        await p.evaluate(() => {
          const estado = /** @type {typeof globalThis & { imagenesPrueba: Map<string, Blob> }} */ (
            globalThis
          );
          estado.imagenesPrueba = new Map();
          const crear = URL.createObjectURL.bind(URL);
          URL.createObjectURL = (objeto) => {
            const url = crear(objeto);
            if (objeto instanceof Blob) estado.imagenesPrueba.set(url, objeto);
            return url;
          };
        });
        await i.getByLabel('Elegir imagen', { exact: true }).setInputFiles({
          name: 'imagen.svg',
          mimeType: 'image/svg+xml',
          buffer: Buffer.from('<svg/>'),
        });
        await expect(i.getByRole('alert')).toContainText('JPEG, PNG o WebP');
        await i
          .getByLabel('Elegir imagen', { exact: true })
          .setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: imagen });
        await expect(i.getByRole('img')).toBeVisible();
        await expect(i.getByRole('status')).toContainText('Imagen preparada');
        if (completo) {
          await expect(i.getByRole('button', { name: 'Subir imagen', exact: true })).toBeDisabled();
          await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
          await expect(f.getByText('Producto guardado.', { exact: true })).toBeVisible();
        }
        await i.getByRole('heading').scrollIntoViewIfNeeded();
        await revisarCatalogo(
          p,
          'nu-imagen-producto',
          completo ? 'T4.5e' : 'T4.5c',
          `imagen-${w}-${color}`,
        );
        await c.contexto.setOffline(true);
        await expect(i.getByRole('button', { name: 'Subir imagen', exact: true })).toBeDisabled();
        await c.contexto.setOffline(false);
        const preparado = await i.getByRole('img').evaluate(async (img) => {
          const estado = /** @type {typeof globalThis & { imagenesPrueba: Map<string, Blob> }} */ (
            globalThis
          );
          const blob = estado.imagenesPrueba.get(img.getAttribute('src') ?? '');
          if (!blob) throw new Error('Falta el blob preparado por la app.');
          return Array.from(new Uint8Array(await blob.arrayBuffer()));
        });
        const jpeg = Buffer.from(preparado);
        assert.ok(jpeg.length <= 150 * 1024);
        const dimensiones = await sharp(jpeg).metadata();
        assert.equal(dimensiones.width, 1024);
        assert.equal(dimensiones.height, 768);
        assert.equal(dimensiones.exif, undefined);
        const peticion = p.waitForRequest(
          (r) => r.method() === 'POST' && r.url().endsWith('/imagen'),
        );
        await i.getByRole('button', { name: 'Subir imagen', exact: true }).click();
        const req = await peticion;
        assert.match(req.headers()['content-type'] ?? '', /multipart\/form-data/);
        await expect(i.getByRole('status')).toHaveText('Imagen guardada.');
        const filas = await enEmpresa(c.cuenta.id, () =>
          cliente.query(
            'SELECT id,imagen_archivo_id,version,precio_venta::text,costo::text,stock_minimo::text,controla_inventario,precio_incluye_iva FROM producto WHERE empresa_id=$1',
            [c.cuenta.id],
          ),
        );
        assert.equal(filas.rowCount, 1);
        assert.ok(filas.rows[0].imagen_archivo_id);
        assert.equal(filas.rows[0].version, 2);
        if (completo) {
          const fila = filas.rows[0];
          assert.equal(fila.precio_venta, '1234.50');
          assert.equal(fila.costo, '12.34');
          assert.equal(fila.stock_minimo, '2.125');
          assert.equal(fila.controla_inventario, true);
          assert.equal(fila.precio_incluye_iva, true);
        }
        await p.goto(`${c.base}/productos/${filas.rows[0].id}/editar`);
        await expect(p.locator('nu-imagen-producto').getByRole('img')).toBeVisible();
        const privada = await p.request.get(
          `${c.base}/api/v1/productos/${filas.rows[0].id}/imagen?variante=miniatura`,
        );
        assert.equal(privada.status(), 401);
        if (completo) {
          await f.getByLabel('Precio de venta', { exact: true }).fill('0.01');
          await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
          await expect(f.getByText('Producto guardado.', { exact: true })).toBeVisible();
          const editado = await enEmpresa(c.cuenta.id, () =>
            cliente.query(
              'SELECT imagen_archivo_id,version,precio_venta::text FROM producto WHERE empresa_id=$1',
              [c.cuenta.id],
            ),
          );
          assert.equal(editado.rows[0].version, 3);
          assert.equal(editado.rows[0].imagen_archivo_id, filas.rows[0].imagen_archivo_id);
          assert.equal(editado.rows[0].precio_venta, '0.01');
          await f.getByRole('link', { name: 'Consultar catálogo', exact: true }).click();
          const lista = p.locator('nu-productos').filter({ visible: true });
          await expect(lista.getByRole('status')).toHaveText('1 producto encontrado');
          await expect(
            lista.getByText('$0.01', { exact: true }).filter({ visible: true }),
          ).toBeVisible();
          await p.waitForLoadState('networkidle');
          await c.contexto.setOffline(true);
          await lista
            .getByRole('searchbox', { name: 'Buscar productos', exact: true })
            .fill('00001234');
          await expect(lista.getByRole('status')).toHaveText('1 producto encontrado');
          await expect(
            lista.getByRole('link', { name: 'Nuevo producto', exact: true }),
          ).toHaveCount(0);
          await revisarCatalogo(p, 'nu-productos', 'T4.5e', `catalogo-${w}-${color}`);
        }
      } finally {
        await c.cerrar();
      }
    });
