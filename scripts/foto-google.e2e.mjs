import { test } from 'node:test';
import { expect } from '@playwright/test';
import sharp from 'sharp';
import { abrirCatalogo, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';

test(
  'muestra la foto de Google y recupera las iniciales si la imagen falla',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const url = 'https://lh3.googleusercontent.com/a/foto-sintetica';
      await cliente.query('UPDATE usuario SET foto_google_url=$1 WHERE id=$2', [
        url,
        p.cuenta.usuario_id,
      ]);
      const foto = await sharp({
        create: { width: 64, height: 64, channels: 3, background: '#1e7b4a' },
      })
        .png()
        .toBuffer();
      await p.contexto.route(url, (ruta) => ruta.fulfill({ body: foto, contentType: 'image/png' }));
      await p.pagina.goto(p.base + '/ajustes');
      const perfil = p.pagina.locator('.perfil-cuenta');
      await expect(perfil.locator('.perfil-avatar img')).toHaveAttribute('src', url);
      await expect(perfil.locator('.perfil-avatar img')).toHaveJSProperty('naturalWidth', 64);
      for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme });
          await revisarPago(
            p.pagina,
            '.perfil-cuenta',
            'T-NEG.3',
            `${colorScheme}-${width}x${height}`,
          );
        }
      }
      await expect(p.pagina.locator('.usuario-avatar-lateral img')).toHaveAttribute('src', url);
      await p.contexto.unroute(url);
      await p.contexto.route(url, (ruta) => ruta.abort());
      await p.pagina.reload();
      await expect(perfil.locator('.perfil-avatar')).toHaveText('PS');
    } finally {
      await p.cerrar();
    }
  },
);
