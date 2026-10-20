import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import './storage-imagen-prueba.mjs';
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
        await f.getByRole('button', { name: 'Guardar producto', exact: true }).click();
        await expect(f.getByRole('status')).toHaveText('Producto guardado.');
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
        await i.getByRole('heading').scrollIntoViewIfNeeded();
        await revisarCatalogo(p, 'nu-imagen-producto', 'T4.5c', `imagen-${w}-${color}`);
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
          cliente.query('SELECT id,imagen_archivo_id,version FROM producto WHERE empresa_id=$1', [
            c.cuenta.id,
          ]),
        );
        assert.equal(filas.rowCount, 1);
        assert.ok(filas.rows[0].imagen_archivo_id);
        assert.equal(filas.rows[0].version, 2);
        await p.goto(`${c.base}/productos/${filas.rows[0].id}/editar`);
        await expect(p.locator('nu-imagen-producto').getByRole('img')).toBeVisible();
        const privada = await p.request.get(
          `${c.base}/api/v1/productos/${filas.rows[0].id}/imagen?variante=miniatura`,
        );
        assert.equal(privada.status(), 401);
      } finally {
        await c.cerrar();
      }
    });
