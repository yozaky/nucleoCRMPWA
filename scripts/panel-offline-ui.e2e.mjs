import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { sembrarPanel, abrirPanel } from './ui-panel-prueba.mjs';
test(
  'PWA reabre el panel sin red, fecha una copia vencida y recupera actualización',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio', {
      serviceWorkers: 'allow',
    });
    try {
      await sembrarPanel(p, true);
      const panel = await abrirPanel(p);
      await p.contexto.setOffline(true);
      await p.pagina.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const r = globalThis.indexedDB.open('nu-datos');
            r.onerror = () => reject(Error('No se pudo abrir la copia sintética.'));
            r.onsuccess = () => {
              const db = r.result,
                tx = db.transaction('meta', 'readwrite'),
                tabla = tx.objectStore('meta'),
                q = tabla.get('panel:resumen');
              q.onsuccess = () => {
                const f = q.result;
                if (!f) {
                  tx.abort();
                  return;
                }
                const d = JSON.parse(f.valor);
                d.resumen.generado_en = new Date(Date.now() - 600_000).toISOString();
                d.resumen.vigente_hasta = new Date(Date.now() - 480_000).toISOString();
                tabla.put({ ...f, valor: JSON.stringify(d) });
              };
              tx.oncomplete = () => {
                db.close();
                resolve(true);
              };
              tx.onabort = () => {
                db.close();
                reject(Error('No se pudo fechar la copia sintética.'));
              };
            };
          }),
      );
      await p.pagina.reload();
      await expect(panel.locator('.importe')).toHaveText('$156.60', { timeout: 30000 });
      await expect(panel.locator('.aviso-copia')).toContainText(
        'Sin conexión. Se muestra la última descarga y necesita actualizarse.',
      );
      await expect(
        panel.getByRole('button', { name: 'Actualizar panel', exact: true }),
      ).toBeDisabled();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-panel',
            'T8.1p',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await p.contexto.setOffline(false);
      await expect(panel.locator('.aviso-copia')).toHaveCount(0, { timeout: 30000 });
      await expect(
        panel.getByRole('button', { name: 'Actualizar panel', exact: true }),
      ).toBeEnabled();
      await expect(panel.locator('.importe')).toHaveText('$156.60');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'carga, error recuperable y resumen sin actividad conservan una acción útil',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    /** @type {()=>void} */ let liberar = () => undefined;
    /** @type {Promise<void>} */ const espera = new Promise((resolve) => {
      liberar = () => resolve();
    });
    let falla = true;
    try {
      await p.pagina.route('**/api/v1/panel/resumen', async (ruta) => {
        if (!falla) {
          await ruta.continue();
          return;
        }
        await espera;
        await ruta.fulfill({
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            title: 'Servicio no disponible',
            status: 503,
            code: 'ESTADO_INVALIDO',
            detail: 'Falla sintética recuperable.',
          }),
        });
      });
      await p.pagina.goto(p.base + '/panel');
      const panel = p.pagina.locator('nu-panel').filter({ visible: true });
      await expect(panel.locator('nu-esqueleto-lista')).toBeVisible();
      liberar();
      await expect(panel.getByRole('alert')).toContainText('No se pudo actualizar el panel.');
      falla = false;
      await panel.getByRole('button', { name: 'Actualizar panel', exact: true }).click();
      await expect(panel.locator('.estado-vacio')).toContainText(
        'No hay actividad en los indicadores disponibles.',
      );
      await expect(panel.getByRole('link', { name: 'Ver ventas', exact: true })).toBeVisible();
      await expect(panel.locator('nu-ventas-panel svg')).toHaveCount(0);
      await revisarPago(p.pagina, 'nu-panel', 'T8.1p');
    } finally {
      liberar();
      await p.cerrar();
    }
  },
);
