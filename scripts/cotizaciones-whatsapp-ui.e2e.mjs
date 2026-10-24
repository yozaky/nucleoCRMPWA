import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarPdfUi } from './pdf-ui-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'un toque comprueba el contacto y abre la cotización en WhatsApp sin enviar automáticamente',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {string[]} */ const enlaces = [];
    try {
      const id = await sembrarPdfUi(p, 'cotizacion');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE cliente SET whatsapp='+525500000001',acepta_contacto=true WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await p.pagina.goto(p.base + '/ventas/cotizaciones/' + id);
      const detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
      const boton = detalle.getByRole('button', { name: 'Enviar por WhatsApp', exact: true });
      await expect(boton).toBeEnabled({ timeout: 30000 });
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
          await revisar(
            p.pagina,
            'nu-cotizacion',
            (tema === 'light' ? 'claro' : 'oscuro') + '-' + width + 'x' + height,
            'T6.5o2',
          );
        }
      // Intercepta la navegación antes de cualquier conexión con WhatsApp o personas reales.
      await p.pagina.route('https://wa.me/**', async (ruta) => {
        enlaces.push(ruta.request().url());
        await ruta.fulfill({
          status: 200,
          contentType: 'text/plain',
          body: 'Destino sintético de WhatsApp.',
        });
      });
      await boton.click();
      await expect.poll(() => enlaces.length, { timeout: 30000 }).toBe(1);
      const url = new URL(enlaces[0] ?? '');
      assert.equal(url.pathname, '/525500000001');
      assert.ok(url.searchParams.get('text')?.includes('COT-000001 por $1,392.00 MXN'));
      await p.pagina.goBack();
      await expect
        .poll(
          async () => {
            const r = await enEmpresa(p.cuenta.id, () =>
              cliente.query(
                "SELECT count(*) FROM actividad WHERE empresa_id=$1 AND tipo='whatsapp'",
                [p.cuenta.id],
              ),
            );
            return r.rows[0].count;
          },
          { timeout: 30000 },
        )
        .toBe('1');
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT estado,version FROM cotizacion WHERE id=$1', [id]),
      );
      assert.deepEqual(r.rows, [{ estado: 'borrador', version: 1 }]);
    } finally {
      await p.cerrar();
    }
  },
);
