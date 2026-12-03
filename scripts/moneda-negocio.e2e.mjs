import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { datoLocal, revisarPago } from './ui-pagos-prueba.mjs';
import { abrirPanel } from './ui-panel-prueba.mjs';

test(
  'el dueño cambia la moneda, las ventas nuevas la heredan y el historial conserva MXN',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      const { c, hoy } = await enEmpresa(p.cuenta.id, async () => {
        const r = await cliente.query(
          "INSERT INTO cliente (empresa_id,tipo,nombre) VALUES ($1,'persona','Papelería sintética') RETURNING id",
          [p.cuenta.id],
        );
        const fecha = await cliente.query(
          'SELECT (now() AT TIME ZONE zona_horaria)::date::text AS hoy FROM empresa WHERE id=$1',
          [p.cuenta.id],
        );
        return { c: String(r.rows[0].id), hoy: String(fecha.rows[0].hoy) };
      });
      const consulta = p.pagina.waitForRequest((r) =>
        new URL(r.url()).pathname.endsWith('/empresa/perfil'),
      );
      await p.pagina.goto(p.base + '/ajustes/negocio');
      const autorizacion = (await consulta).headers().authorization;
      assert.ok(autorizacion);
      /** @param {string} ruta @param {unknown} data */
      const post = (ruta, data) =>
        p.contexto.request.post(p.base + '/api/v1/' + ruta, {
          headers: { Authorization: autorizacion, 'Idempotency-Key': randomUUID() },
          data,
        });
      /** @param {string} precio */
      const crear = async (precio) => {
        const r = await post('notas-venta', {
          cliente_id: c,
          fecha_emision: hoy,
          condicion_pago: 'contado',
          partidas: [
            {
              orden: 0,
              descripcion: 'Servicio sintético',
              unidad: 'Servicio',
              cantidad: '1',
              precio_unitario: precio,
              precio_incluye_iva: false,
              descuento_pct: '0',
              tasa_impuesto: '0',
              exento: true,
            },
          ],
        });
        assert.equal(r.status(), 201, await r.text());
        const d = /** @type {{nota_venta:{id:string; version:number; moneda:string}}} */ (
          await r.json()
        ).nota_venta;
        const emitida = await post(`notas-venta/${d.id}/emitir`, { version: d.version });
        assert.equal(emitida.status(), 200, await emitida.text());
        return d;
      };
      const anterior = await crear('20.50');
      assert.equal(anterior.moneda, 'MXN');

      const f = p.pagina.locator('nu-negocio-ajustes');
      const moneda = f.locator('ion-select[label="Moneda predeterminada"]');
      await moneda.click();
      await p.pagina.getByRole('radio', { name: /USD/ }).click();
      await p.pagina.getByRole('button', { name: /^(OK|Okay|Aceptar)$/i }).click();
      await f.getByRole('button', { name: 'Guardar datos', exact: true }).click();
      await expect(f.getByText('Datos guardados.', { exact: true })).toBeVisible();
      await expect(moneda).toHaveJSProperty('value', 'USD');

      const nueva = await crear('65.20');
      assert.equal(nueva.moneda, 'USD');
      const historica = await p.contexto.request.get(
        p.base + '/api/v1/notas-venta/' + anterior.id,
        {
          headers: { Authorization: autorizacion },
        },
      );
      assert.equal((await historica.json()).nota_venta.moneda, 'MXN');
      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-negocio-ajustes',
            'T-NEG.2e',
            process.argv.includes('--solo-panel') ? null : `${tema}-${width}x${height}`,
          );
        }
      }
      await p.pagina.goto(p.base + '/ventas/notas-venta/nueva');
      await expect(
        p.pagina
          .getByText(/Importes en USD/)
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      await p.pagina.goto(p.base + '/cobranza/clientes/' + c);
      const cuenta = p.pagina.locator('nu-estado-cuenta');
      const saldo = cuenta.locator('.kpi-cobranza').filter({ hasText: 'Saldo vigente' });
      await expect(saldo).toContainText(/USD\s+65\.20/);
      await cuenta.locator('ion-select[label="Moneda"]').click();
      await p.pagina.getByRole('radio', { name: 'MXN', exact: true }).click();
      await p.pagina.getByRole('button', { name: /^(OK|Okay|Aceptar)$/i }).click();
      await expect(saldo).toContainText('$20.50');

      const panel = await abrirPanel(p);
      await expect(panel.locator('.importe')).toHaveText(/USD\s+65\.20/);
      await expect(panel.locator('nu-ventas-panel')).toContainText(/USD\s+65\.20/);
      await expect(panel.locator('nu-indicadores-panel')).toContainText(/USD\s+65\.20/);
      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-panel', 'T-NEG.2f', `${tema}-${width}x${height}`);
        }
      }
      await p.pagina.goto(p.base + '/inicio');
      await expect
        .poll(() => datoLocal(p.pagina, 'nota_venta', p.cuenta.id, nueva.id, 'saldo'), {
          timeout: 20000,
        })
        .toBe('65.20');
      await p.pagina.getByRole('button', { name: 'Corte del día', exact: true }).click();
      const venta = p.pagina.locator('.cuerpo-corte .kpi-corte').filter({ hasText: 'Vendido hoy' });
      await expect(venta.getByText(/USD\s+65\.20/)).toBeVisible({ timeout: 15000 });
    } finally {
      await p.cerrar();
    }
  },
);
