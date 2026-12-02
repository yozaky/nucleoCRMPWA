import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrarCuenta, revisarPago } from './ui-pagos-prueba.mjs';
import path from 'node:path';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

test(
  'primera apertura de Cobros sin red permite elegir cliente y guardar un recibo',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      serviceWorkers: 'allow',
    });
    try {
      const clienteId = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/sincronizacion');
      const sincronizar = p.pagina.locator('#guardado-sincronizar');
      await expect(sincronizar).toBeEnabled({ timeout: 30000 });
      await sincronizar.click();
      await expect(p.pagina.getByText('Sincronización al día.', { exact: true })).toBeVisible({
        timeout: 30000,
      });
      await p.pagina.waitForLoadState('networkidle');
      /** @type {string[]} */
      const consultasCobros = [];
      p.pagina.on('request', (peticion) => {
        const ruta = new URL(peticion.url()).pathname;
        if (/^\/api\/v1\/(cobranza|pagos)\b|\/estado-de-cuenta$/.test(ruta))
          consultasCobros.push(ruta);
      });
      await p.contexto.setOffline(true);
      await p.pagina.goto(p.base + '/cobranza');

      const cobranza = p.pagina.locator('nu-cobranza').filter({ visible: true });
      await expect(cobranza.getByRole('heading', { name: 'Cobros', exact: true })).toBeVisible();
      await expect(cobranza.getByRole('status')).toContainText('Puedes registrar cobros');
      await expect(cobranza.getByRole('link', { name: 'Historial de cobros' })).toBeVisible();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-cobranza', 'T7.6p', `${tema}-${width}x${height}`);
        }
      await cobranza.getByRole('link', { name: 'Historial de cobros' }).click();
      const historial = p.pagina.locator('nu-pagos').filter({ visible: true });
      await expect(historial.getByRole('heading', { name: 'Historial de cobros' })).toBeVisible();
      await historial.getByRole('link', { name: 'Cobros', exact: true }).click();
      await cobranza.getByRole('button', { name: 'Registrar cobro', exact: true }).click();
      const formulario = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      const selector = formulario.locator('ion-select[label="Cliente del cobro"]');
      const clienteOpcion = selector.locator('ion-select-option').filter({ hasText: 'Papelería' });
      await expect(clienteOpcion).toHaveCount(1);
      await selector.click();
      const opciones = p.pagina.locator('ion-alert');
      await opciones.getByRole('radio', { name: 'Papelería sintética' }).click();
      await opciones.getByRole('button', { name: /^(OK|Okay|Aceptar)$/i }).click();
      await formulario.getByRole('textbox', { name: 'Monto del cobro', exact: true }).fill('40.04');
      await formulario.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
      await expect(formulario.getByRole('textbox', { name: 'Abono a NV-000003' })).toBeVisible();
      await formulario.getByRole('button', { name: 'Guardar cobro sin conexión' }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Recibo local', exact: true }),
      ).toBeVisible();
      await expect(
        p.pagina.getByRole('link', { name: 'Consultar estado de cuenta del cliente' }),
      ).toHaveCount(0);
      const sinEnviar = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int n FROM pago WHERE cliente_id=$1', [clienteId]),
      );
      assert.deepEqual(sinEnviar.rows, [{ n: 0 }]);
      assert.deepEqual(consultasCobros, []);
      await p.contexto.setOffline(false);
      const recibo = p.pagina.locator('nu-pago').filter({ visible: true });
      await recibo.getByRole('button', { name: 'Actualizar cobro', exact: true }).click();
      await expect(recibo.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      const enviados = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int n FROM pago WHERE cliente_id=$1', [clienteId]),
      );
      assert.deepEqual(enviados.rows, [{ n: 1 }]);
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'pago sin red conserva campos ante fallo local, recarga y confirma abonos sin duplicar',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio', {
      serviceWorkers: 'allow',
    });
    try {
      const c = await sembrarCuenta(p);
      await p.pagina.goto(p.base + '/cobranza/pagos/nuevo?cliente_id=' + c);
      let f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await expect(
        f.getByRole('textbox', { name: 'Abono a NV-000003', exact: true }),
      ).toBeVisible();
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      f = p.pagina.locator('nu-pago-formulario').filter({ visible: true });
      await expect(
        f.getByRole('button', { name: 'Guardar cobro sin conexión', exact: true }),
      ).toBeEnabled({ timeout: 30000 });
      await expect(
        f.getByRole('textbox', { name: 'Abono a NV-000003', exact: true }),
      ).toBeVisible();
      await f.getByRole('textbox', { name: 'Monto del cobro', exact: true }).fill('40.04');
      await f.getByRole('button', { name: 'Sugerir abonos', exact: true }).click();
      await p.pagina.evaluate(() => {
        const agregar = globalThis.IDBObjectStore.prototype.add;
        let fallar = true;
        globalThis.IDBObjectStore.prototype.add =
          /** @this {IDBObjectStore} @param {unknown} valor @param {IDBValidKey} [clave] */ function (
            valor,
            clave,
          ) {
            if (this.name === 'outbox' && fallar) {
              fallar = false;
              throw new globalThis.DOMException('Fallo sintético', 'QuotaExceededError');
            }
            return clave === undefined
              ? agregar.call(this, valor)
              : agregar.call(this, valor, clave);
          };
      });
      await f.getByRole('button', { name: 'Guardar cobro sin conexión', exact: true }).click();
      await expect(f.getByRole('alert')).toContainText(
        'No se pudo guardar el cobro en este dispositivo.',
      );
      await expect(f.getByRole('textbox', { name: 'Monto del cobro', exact: true })).toHaveValue(
        '40.04',
      );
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
            'T7.6k',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
          if (width === 375 && process.argv.includes('--capturas')) {
            await f
              .getByRole('button', { name: 'Guardar cobro sin conexión', exact: true })
              .scrollIntoViewIfNeeded();
            await p.pagina.screenshot({
              path: path.join(
                RAIZ_REPOSITORIO,
                'docs/capturas/T7.6k',
                `${tema === 'light' ? 'claro' : 'oscuro'}-inferior.png`,
              ),
              animations: 'disabled',
            });
          }
        }
      await f.getByRole('button', { name: 'Guardar cobro sin conexión', exact: true }).click();
      const d = p.pagina.locator('nu-pago').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Recibo local', exact: true })).toBeVisible();
      const id = new URL(p.pagina.url()).pathname.split('/').at(-1);
      await p.pagina.reload();
      await expect(d.getByRole('heading', { name: 'Recibo local', exact: true })).toBeVisible({
        timeout: 30000,
      });
      const antes = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*)::int n FROM pago WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(antes.rows[0].n, 0);
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar cobro', exact: true }).click();
      await expect(d.getByRole('heading', { name: 'REC-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT (SELECT count(*)::int FROM pago WHERE empresa_id=$1)n,(SELECT min(id::text) FROM pago WHERE empresa_id=$1)id,(SELECT saldo_cache::text FROM cliente WHERE empresa_id=$1 AND id=$2)saldo',
          [p.cuenta.id, c],
        ),
      );
      assert.deepEqual(r.rows, [{ n: 1, id, saldo: '20.02' }]);
    } finally {
      await p.cerrar();
    }
  },
);
