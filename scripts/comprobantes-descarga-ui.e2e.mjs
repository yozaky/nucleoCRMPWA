import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { pagoDetalleSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';
import { pdfSintetico } from './comprobantes-fixture.mjs';
test(
  'recibo descarga comprobante privado; seis capturas, axe, desconexión y contador',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
      const f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await expect(f.getByLabel('Monto del cobro', { exact: true })).toBeEnabled();
      await f.getByLabel('Monto del cobro', { exact: true }).fill('1.01');
      await expect(f.getByLabel('Archivo opcional', { exact: true })).toHaveCount(1);
      const eleccion = p.pagina.waitForEvent('filechooser');
      await f.getByRole('button', { name: 'Elegir archivo', exact: true }).click();
      await (
        await eleccion
      ).setFiles({
        name: 'sintetico.pdf',
        mimeType: 'application/pdf',
        buffer: pdfSintetico,
      });
      await expect(f.getByText('Comprobante adjunto.', { exact: true })).toBeVisible();
      const respuesta = p.pagina.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/v1/pagos' && r.request().method() === 'POST',
      );
      await f.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      const r = await respuesta;
      assert.equal(r.status(), 201);
      const d = pagoDetalleSchema.parse(await r.json());
      const detalle = p.pagina.locator('nu-pago').filter({ visible: true }),
        boton = detalle.getByRole('button', { name: 'Descargar comprobante', exact: true });
      await expect(boton).toBeEnabled();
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
            'nu-pago',
            'T7.3g',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      const descargar = async () => {
        const promesa = p.pagina.waitForEvent('download');
        await boton.click();
        const descarga = await promesa;
        assert.equal(descarga.suggestedFilename(), 'comprobante.pdf');
        const ruta = await descarga.path();
        assert.ok(ruta);
        assert.deepEqual(await readFile(ruta), pdfSintetico);
      };
      await descargar();
      await p.contexto.setOffline(true);
      await expect(boton).toBeDisabled();
      await p.contexto.setOffline(false);
      await expect(boton).toBeEnabled();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE membresia SET rol_id=(SELECT id FROM rol WHERE empresa_id IS NULL AND clave='contador') WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      await p.pagina.reload();
      await expect(boton).toBeEnabled();
      await expect(
        detalle.getByRole('button', { name: 'Cancelar cobro', exact: true }),
      ).toHaveCount(0);
      await descargar();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE cliente SET eliminado_en=now() WHERE empresa_id=$1 AND id=$2', [
          p.cuenta.id,
          c,
        ]),
      );
      const ultima = p.pagina.waitForResponse((r) =>
        new URL(r.url()).pathname.endsWith('/comprobante'),
      );
      await boton.click();
      assert.equal((await ultima).status(), 404);
      // El pull puede retirar el recibo junto con el cliente antes de mostrar el error del adjunto.
      await expect(detalle.getByRole('alert')).toBeVisible();
      assert.ok(d.pago.comprobante_archivo_id);
    } finally {
      await p.cerrar();
    }
  },
);
