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
      for (const [nombre, icono] of /** @type {const} */ ([
        ['Enviar por WhatsApp', 'logo-whatsapp'],
        ['Ver PDF', 'document-text-outline'],
        ['Imagen para WhatsApp', 'image-outline'],
        ['Copiar texto para WhatsApp', 'copy-outline'],
      ])) {
        const accion = detalle.locator('ion-button').filter({ hasText: nombre });
        await expect(accion.locator(`ion-icon[name="${icono}"] svg`)).toHaveCount(1);
      }
      if (!process.argv.includes('--revision')) await capturar(p, 'T-NEG.4b/ventas');
      // Intercepta la navegación antes de cualquier conexión con WhatsApp o personas reales.
      await p.pagina.route('https://wa.me/**', async (ruta) => {
        assert.equal(ruta.request().isNavigationRequest(), true);
        await ruta.abort();
        enlaces.push(ruta.request().url());
      });
      await boton.click();
      await expect.poll(() => enlaces.length, { timeout: 30000 }).toBe(1);
      const url = new URL(enlaces[0] ?? '');
      assert.equal(url.pathname, '/525500000001');
      assert.ok(url.searchParams.get('text')?.includes('COT-000001 por $1,392.00 MXN'));
      await p.pagina.goto(p.base + '/ventas/cotizaciones/' + id);
      await expect(boton).toBeEnabled();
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

/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {string} tarea */
async function capturar(p, tarea) {
  for (const tema of /** @type {const} */ (['light', 'dark']))
    for (const [width, height] of /** @type {const} */ ([
      [375, 812],
      [768, 1024],
      [1280, 800],
    ])) {
      await p.pagina.emulateMedia({ colorScheme: tema });
      await p.pagina.setViewportSize({ width, height });
      await expect(p.pagina.locator('ion-toast').filter({ visible: true })).toHaveCount(0, {
        timeout: 10000,
      });
      await expect(
        p.pagina.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }),
      ).toBeInViewport();
      const lineasFolio = await p.pagina
        .getByRole('heading', { name: 'COT-000001', exact: true })
        .evaluate((el) => {
          const rango = el.ownerDocument.createRange();
          rango.selectNodeContents(el);
          return rango.getClientRects().length;
        });
      assert.equal(lineasFolio, 1);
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
        tarea,
      );
    }
}

test(
  'oposición y números incompletos impiden abrir el chat sin registrar envíos',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      const id = await sembrarPdfUi(p, 'cotizacion');
      await p.pagina.goto(p.base + '/ventas/cotizaciones/' + id);
      await p.pagina.waitForLoadState('networkidle');
      const panel = p.pagina.locator('nu-whatsapp-cotizacion');
      let aperturas = 0;
      await p.pagina.route('https://wa.me/**', async (ruta) => {
        aperturas++;
        await ruta.abort();
      });
      for (const [acepta, telefono, mensaje] of /** @type {const} */ ([
        [
          false,
          '+525500000001',
          'El cliente no acepta mensajes de seguimiento. Revisa su autorización en la ficha.',
        ],
        [true, null, 'Agrega el número de WhatsApp en la ficha del cliente.'],
        [true, '+520000000000', 'Corrige el número de WhatsApp en la ficha del cliente.'],
      ])) {
        await enEmpresa(p.cuenta.id, () =>
          cliente.query('UPDATE cliente SET acepta_contacto=$2,whatsapp=$3 WHERE empresa_id=$1', [
            p.cuenta.id,
            acepta,
            telefono,
          ]),
        );
        await panel.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }).click();
        await expect(panel.getByRole('status')).toHaveText(mensaje);
      }
      await capturar(p, 'T6.5o3');
      assert.equal(aperturas, 0);
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query("SELECT count(*) FROM actividad WHERE empresa_id=$1 AND tipo='whatsapp'", [
          p.cuenta.id,
        ]),
      );
      assert.equal(r.rows[0].count, '0');
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'una respuesta preparada antes de abandonar la cotización no abre WhatsApp después',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    /** @type {()=>void} */ let liberar = () => {};
    const puerta = new Promise((resolve) => {
      liberar = () => resolve(null);
    });
    let retenida = false,
      aperturas = 0;
    try {
      const id = await sembrarPdfUi(p, 'cotizacion');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE cliente SET whatsapp='+525500000001',acepta_contacto=true WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await p.pagina.goto(p.base + '/ventas/cotizaciones/' + id);
      await p.pagina.route('https://wa.me/**', async (ruta) => {
        aperturas++;
        await ruta.abort();
      });
      await p.pagina.route('**/api/v1/cotizaciones/*/whatsapp', async (ruta) => {
        const r = await ruta.fetch();
        assert.equal(r.status(), 200);
        retenida = true;
        await puerta;
        await ruta.fulfill({ response: r });
      });
      await p.pagina.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }).click();
      await expect.poll(() => retenida).toBe(true);
      await p.pagina.getByRole('link', { name: 'Volver a cotizaciones', exact: true }).click();
      liberar();
      await p.pagina.waitForLoadState('networkidle');
      await expect(
        p.pagina.getByRole('heading', { name: 'Cotizaciones', exact: true }),
      ).toBeVisible();
      assert.equal(aperturas, 0);
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query("SELECT count(*) FROM actividad WHERE empresa_id=$1 AND tipo='whatsapp'", [
          p.cuenta.id,
        ]),
      );
      assert.equal(r.rows[0].count, '0');
    } finally {
      liberar();
      await p.cerrar();
    }
  },
);

test(
  'Contador solo consulta y Caja o plan Gratis no muestran la acción',
  { timeout: 120000 },
  async () => {
    for (const rol of /** @type {const} */ (['contador', 'caja_almacen', 'dueno'])) {
      const p = await abrirCatalogo(1280, 800, 'dark', rol, rol === 'dueno' ? 'gratis' : 'negocio');
      try {
        const id = await sembrarPdfUi(p, 'cotizacion');
        await p.pagina.goto(p.base + '/ventas/cotizaciones/' + id);
        if (rol === 'contador')
          await expect(
            p.pagina.getByRole('heading', { name: 'COT-000001', exact: true }),
          ).toBeVisible();
        else await expect(p.pagina).toHaveURL(/sin-acceso/);
        await expect(
          p.pagina.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }),
        ).toHaveCount(0);
      } finally {
        await p.cerrar();
      }
    }
  },
);
