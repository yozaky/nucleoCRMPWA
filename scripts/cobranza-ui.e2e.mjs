import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { estadoCuentaRespuestaSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';

const carpetaCapturas = process.argv.includes('--acciones') ? 'T-NEG.4b' : 'T-NEG.4a';
test(
  'resumen, vencidas y estado de cuenta con filtros, PDF y seis capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      const c = await sembrarCuenta(p);
      await enEmpresa(p.cuenta.id, async () => {
        await cliente.query(
          "INSERT INTO nota_venta(empresa_id,cliente_id,vendedor_id,folio,fecha_emision,subtotal,total) SELECT $1,$2,$3,'NV-000004',(now() AT TIME ZONE zona_horaria)::date-2,5.03,5.03 FROM empresa WHERE id=$1",
          [p.cuenta.id, c, p.cuenta.membresia_id],
        );
        await cliente.query(
          "INSERT INTO nota_venta_partida(empresa_id,nota_venta_id,orden,descripcion,unidad,cantidad,precio_unitario,precio_incluye_iva,descuento_pct,tasa_impuesto,exento,importe,impuesto_monto,total_partida) SELECT empresa_id,id,0,'Servicio sintético','Servicio',1,total,false,0,0,true,total,0,total FROM nota_venta WHERE empresa_id=$1 AND folio='NV-000004'",
          [p.cuenta.id],
        );
        await cliente.query(
          "UPDATE nota_venta SET estado='emitida',fecha_vencimiento=fecha_emision+1,saldo=total,clave_emision='vencida',version_emision=version,emitida_en=now() WHERE empresa_id=$1 AND folio='NV-000004'",
          [p.cuenta.id],
        );
        await cliente.query(
          'UPDATE cliente SET saldo_cache=saldo_cache+5.03 WHERE empresa_id=$1 AND id=$2',
          [p.cuenta.id, c],
        );
      });
      await p.pagina.goto(p.base + '/cobranza');
      const resumen = p.pagina.locator('nu-cobranza').filter({ visible: true });
      await expect(resumen.getByRole('status')).toHaveText('1 cliente en esta página');
      // Al cambiar el día, el saldo vencido también puede coincidir con el total.
      for (const titulo of ['Saldo de notas emitidas', 'Saldo de clientes']) {
        const tarjeta = resumen.locator('.kpi-cobranza').filter({
          has: p.pagina.getByText(titulo, { exact: true }),
        });
        await expect(tarjeta.getByText('$65.09', { exact: true })).toBeVisible();
      }
      await resumen.locator('ion-segment-button[value="vencidas"]').click();
      await expect(resumen.getByRole('status')).toContainText('notas vencidas mostradas');
      await expect(resumen.locator('ion-item').filter({ hasText: 'NV-000004' })).toBeVisible();
      await p.pagina.setViewportSize({ width: 768, height: 1024 });
      await expect(
        resumen.getByRole('table', { name: 'Notas vencidas de esta página' }),
      ).toContainText('NV-000004');
      await resumen.locator('ion-segment-button[value="clientes"]').click();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.emulateMedia({ colorScheme: tema });
          await p.pagina.setViewportSize({ width, height });
          await expect(resumen.locator('table')).toHaveCount(width < 768 ? 0 : 1);
          await expect(resumen.locator('.movil')).toHaveCount(width < 768 ? 1 : 0);
          await p.pagina.evaluate(() =>
            Promise.all(
              globalThis.document
                .getAnimations()
                .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                .map((a) => a.finished.catch(() => {})),
            ),
          );
          await revisarPago(
            p.pagina,
            'nu-cobranza',
            `${carpetaCapturas}/cobros`,
            `${tema === 'dark' ? 'oscuro' : 'claro'}-${width}x${height}`,
          );
        }
      await resumen.getByRole('link', { name: 'Papelería sintética', exact: true }).click();
      const cuenta = p.pagina.locator('nu-estado-cuenta').filter({ visible: true });
      await expect(
        cuenta.getByRole('heading', { name: 'Papelería sintética', exact: true }),
      ).toBeVisible();
      await expect(
        cuenta.getByRole('status').filter({ hasText: 'notas en esta página' }),
      ).toHaveText('4 notas en esta página');
      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await expect(cuenta.locator('table')).toHaveCount(width < 768 ? 0 : 2);
          await expect(cuenta.locator('.movil')).toHaveCount(width < 768 ? 2 : 0);
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-estado-cuenta',
            `${carpetaCapturas}/estado-de-cuenta`,
            `${tema}-${width}x${height}`,
          );
        }
      }
      await cuenta.getByRole('button', { name: 'Ver estado de cuenta PDF', exact: true }).click();
      const visor = p.pagina.locator('nu-lector-pdf');
      const modalPdf = p.pagina.locator('ion-modal').filter({ has: visor });
      await expect(modalPdf).toBeVisible();
      await expect(visor.getByText('Texto de la página 1', { exact: true })).toBeVisible({
        timeout: 30000,
      });
      await visor.getByText('Texto de la página 1', { exact: true }).click();
      await expect(visor.locator('pre')).toContainText('65.09');
      await visor.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await expect(modalPdf).not.toBeVisible();
      await cuenta
        .getByLabel('Desde', { exact: true })
        .fill(new Date(Date.now() + 370 * 86400000).toISOString().slice(0, 10));
      const filtrada = p.pagina.waitForResponse(
        (r) =>
          new URL(r.url()).pathname.endsWith('/estado-de-cuenta') &&
          new URL(r.url()).searchParams.has('fecha_desde'),
        { timeout: 5000 },
      );
      await cuenta.getByRole('button', { name: 'Aplicar fechas', exact: true }).click();
      const r = await filtrada;
      assert.equal(r.status(), 200, await r.text());
      assert.equal(estadoCuentaRespuestaSchema.parse(await r.json()).notas.length, 0);
      await expect(
        cuenta.getByText('No hay notas emitidas en este periodo.', { exact: true }),
      ).toBeVisible();
      await expect(cuenta.getByText('$65.09', { exact: true })).toHaveCount(2);
    } finally {
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['caja_almacen', 'contador']))
  test('cuenta y PDF disponibles sin editar CRM para ' + rol, { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'dark', rol, 'negocio');
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/clientes/' + c);
      const f = p.pagina.locator('nu-estado-cuenta').filter({ visible: true });
      await expect(
        f.getByRole('heading', { name: 'Papelería sintética', exact: true }),
      ).toBeVisible();
      await expect(f.getByRole('button', { name: 'Registrar cobro', exact: true })).toHaveCount(
        rol === 'contador' ? 0 : 1,
      );
      await f.getByRole('button', { name: 'Ver estado de cuenta PDF', exact: true }).click();
      await expect(
        p.pagina.locator('nu-lector-pdf').getByText('Texto de la página 1', { exact: true }),
      ).toBeVisible({ timeout: 30000 });
      assert.ok(!(await f.getByText('Costo', { exact: true }).count()));
    } finally {
      await p.cerrar();
    }
  });
