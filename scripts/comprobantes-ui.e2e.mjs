import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { pagoDetalleSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';
import { pdfSintetico } from './comprobantes-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
test(
  'adjunto real en captura, seis tamaños accesibles y persistencia con respuesta perdida',
  { timeout: 180000 },
  async () => {
    let cortar = true;
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      cortarRespuestaApi: (ruta, codigo) => cortar && ruta === '/api/v1/pagos' && codigo === 201,
    });
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
      const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await expect(f.getByLabel('Monto del cobro', { exact: true })).toBeEnabled();
      await f.getByLabel('Monto del cobro', { exact: true }).fill('10.01');
      await f.getByLabel('Archivo opcional', { exact: true }).setInputFiles({
        name: 'sintetico.pdf',
        mimeType: 'application/pdf',
        buffer: pdfSintetico,
      });
      await expect(f.getByText('Comprobante adjunto.', { exact: true })).toBeVisible();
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
            'nu-pago-formulario',
            'T-UX.7a4b2b',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
          await expect(
            f.getByRole('heading', { name: 'Comprobante del cobro', exact: true }),
          ).toBeVisible();
          if (process.argv.includes('--capturas')) {
            const carpeta = path.join(RAIZ_REPOSITORIO, 'docs/capturas/T-UX.7a4b2b');
            await mkdir(carpeta, { recursive: true });
            await f
              .getByRole('heading', { name: 'Comprobante del cobro', exact: true })
              .scrollIntoViewIfNeeded();
            await p.pagina.screenshot({
              path: path.join(carpeta, `adjunto-${width}-${tema}.png`),
              animations: 'disabled',
            });
          }
        }
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      await expect(f.getByRole('alert')).toBeVisible({ timeout: 25000 });
      await p.pagina.reload();
      await expect(f.getByText('Comprobante adjunto.', { exact: true })).toBeVisible();
      await expect(
        f.getByRole('button', { name: 'Quitar comprobante', exact: true }),
      ).toBeDisabled();
      cortar = false;
      await f.getByRole('button', { name: 'Comprobar el mismo cobro', exact: true }).click();
      await expect(
        p.pagina
          .locator('nu-pago')
          .filter({ visible: true })
          .getByRole('heading', { name: 'REC-000001', exact: true }),
      ).toBeVisible();
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT comprobante_archivo_id,(SELECT count(*) FROM pago WHERE empresa_id=$1)::int n FROM pago WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.equal(r.rows[0].n, 1);
      assert.ok(r.rows[0].comprobante_archivo_id);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'un archivo inválido bloquea el pago hasta omitirlo expresamente',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio');
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
      const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await expect(f.getByLabel('Monto del cobro', { exact: true })).toBeEnabled();
      await f.getByLabel('Monto del cobro', { exact: true }).fill('1.00');
      await f.getByLabel('Archivo opcional', { exact: true }).setInputFiles({
        name: 'falso.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('Contenido sintético sin formato PDF.'),
      });
      await expect(f.locator('nu-comprobante-carga').getByRole('alert')).toBeVisible();
      await expect(f.getByRole('button', { name: 'Registrar cobro', exact: true })).toBeDisabled();
      await f.getByRole('button', { name: 'Continuar sin comprobante', exact: true }).click();
      const respuesta = p.pagina.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/v1/pagos' && r.request().method() === 'POST',
      );
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      const r = await respuesta;
      assert.equal(r.status(), 201);
      assert.equal(pagoDetalleSchema.parse(await r.json()).pago.comprobante_archivo_id, null);
    } finally {
      await p.cerrar();
    }
  },
);
