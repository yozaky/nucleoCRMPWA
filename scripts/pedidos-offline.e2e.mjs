import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrar, revisar } from './ui-cotizaciones-prueba.mjs';

/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function nuevo(p) {
  await p.pagina.goto(p.base + '/ventas/pedidos');
  await p.pagina.waitForLoadState('networkidle');
  await p.pagina.getByRole('link', { name: 'Nuevo pedido', exact: true }).click();
  const f = p.pagina.locator('nu-pedido-formulario').filter({ visible: true });
  await expect(
    p.pagina.locator('ion-select-option').filter({ hasText: 'Papelería sintética' }),
  ).toHaveCount(1);
  await p.contexto.setOffline(true);
  await f.locator('ion-select[formControlName="cliente_id"]').click();
  await p.pagina.getByRole('radio', { name: 'Papelería sintética', exact: true }).click();
  await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
  await f.getByRole('button', { name: 'Buscar producto', exact: true }).click();
  await p.pagina.locator('ion-modal ion-item').filter({ hasText: 'Cuaderno sintético' }).click();
  await expect(p.pagina.locator('ion-modal')).not.toBeVisible();
  await f.getByLabel('Cantidad', { exact: true }).fill('1.500');
  await f.getByLabel('Descuento (%)', { exact: true }).fill('10');
  await f.getByRole('textbox', { name: 'Notas', exact: true }).fill('Entrega en tres días.');
  return f;
}

test(
  'un fallo local conserva los campos, revierte documento y cola y permite reintentar',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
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
              throw new globalThis.DOMException('TECNICO_PRIVADO', 'QuotaExceededError');
            }
            return clave === undefined
              ? agregar.call(this, valor)
              : agregar.call(this, valor, clave);
          };
      });
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(f.getByRole('alert')).toHaveText(
        'No se pudo guardar en este dispositivo. Revisa el espacio disponible y vuelve a intentar.',
      );
      await expect(f.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
        'Entrega en tres días.',
      );
      const conteos = await p.pagina.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const abrir = globalThis.indexedDB.open('nu-datos');
            abrir.onerror = () => reject(abrir.error);
            abrir.onsuccess = () => {
              const db = abrir.result,
                t = db.transaction(['pedido', 'outbox'], 'readonly'),
                c = t.objectStore('pedido').count(),
                o = t.objectStore('outbox').count();
              t.oncomplete = () => {
                db.close();
                resolve([c.result, o.result]);
              };
              t.onerror = () => {
                db.close();
                reject(t.error);
              };
            };
          }),
      );
      assert.deepEqual(conteos, [0, 0]);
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
            'nu-pedido-formulario',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            process.argv.includes('--cierre') ? 'T6.3i20a' : 'T6.3i17',
          );
        }
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Borrador local', exact: true }),
      ).toBeVisible();
      await p.contexto.setOffline(false);
      await p.pagina.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await expect(p.pagina.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(r.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);

for (const tema of /** @type {const} */ (['light', 'dark']))
  test(
    'la PWA reinicia, edita y sincroniza un pedido sin duplicarlo: ' + tema,
    { timeout: 180000 },
    async () => {
      const p = await abrirCatalogo(375, 812, tema, 'dueno', 'inicio', { serviceWorkers: 'allow' });
      /** @type {string[]} */ const errores = [];
      p.pagina.on('pageerror', (e) => errores.push(e.message));
      try {
        await sembrar(p);
        const f = await nuevo(p);
        await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        const d = p.pagina.locator('nu-pedido').filter({ visible: true });
        await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
        const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
        await expect(d.locator('nu-pedido-detalle nu-estado-pedido-local')).toContainText(
          'Pendiente de enviar',
        );
        await expect(
          d.getByRole('button', { name: 'Confirmar pedido', exact: true }),
        ).toBeDisabled();
        await p.pagina.reload();
        await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible({
          timeout: 30000,
        });
        await d.getByRole('link', { name: 'Editar borrador', exact: true }).click();
        const editor = p.pagina.locator('nu-pedido-formulario').filter({ visible: true });
        await expect(editor.getByRole('textbox', { name: 'Notas', exact: true })).toHaveValue(
          'Entrega en tres días.',
        );
        await editor
          .getByRole('textbox', { name: 'Notas', exact: true })
          .fill('Edición guardada después de reiniciar sin conexión.');
        await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        await expect(
          d.getByText('Edición guardada después de reiniciar sin conexión.', { exact: true }),
        ).toBeVisible();
        const vacia = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT count(*) FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
        );
        assert.equal(vacia.rows[0].count, '0');
        await p.contexto.setOffline(false);
        await d.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
        await expect
          .poll(
            async () => {
              const r = await enEmpresa(p.cuenta.id, () =>
                cliente.query('SELECT id,notas,total FROM pedido WHERE empresa_id=$1', [
                  p.cuenta.id,
                ]),
              );
              return r.rows.length === 1 && r.rows[0].id === id ? r.rows[0].notas : null;
            },
            { timeout: 30000 },
          )
          .toBe('Edición guardada después de reiniciar sin conexión.');
        await expect(d.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible();
        await expect(d.locator('nu-pedido-detalle nu-estado-pedido-local')).toBeHidden();
        await d.getByRole('button', { name: 'Confirmar pedido', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Confirmar pedido', exact: true })
          .click();
        await expect(d.locator('nu-estado-etiqueta')).toHaveText('confirmado');
        const r = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT id,total FROM pedido WHERE empresa_id=$1', [p.cuenta.id]),
        );
        assert.deepEqual(r.rows, [{ id, total: '156.60' }]);
        assert.deepEqual(errores, []);
      } finally {
        await p.cerrar();
      }
    },
  );
