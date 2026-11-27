import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { nuevo, sembrar, revisar } from './ui-notas-venta-local-prueba.mjs';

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
                t = db.transaction(['nota_venta', 'outbox'], 'readonly'),
                c = t.objectStore('nota_venta').count(),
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
            'nu-nota-venta-formulario',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            process.argv.includes('--cierre') ? 'T6.6s10b' : 'T6.6s7b',
          );
        }
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Borrador local', exact: true }),
      ).toBeVisible();
      await p.contexto.setOffline(false);
      await p.pagina.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(p.pagina.getByRole('heading', { name: 'NV-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(r.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);

for (const tema of /** @type {const} */ (['light', 'dark']))
  test(
    'la PWA reinicia, edita y sincroniza una nota de venta sin duplicarla: ' + tema,
    { timeout: 180000 },
    async () => {
      const p = await abrirCatalogo(375, 812, tema, 'dueno', 'inicio', { serviceWorkers: 'allow' });
      /** @type {string[]} */ const errores = [];
      p.pagina.on('pageerror', (e) => errores.push(e.message));
      try {
        await sembrar(p);
        const f = await nuevo(p);
        await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
        const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
        await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
        const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
        await expect(d.locator('nu-nota-venta-detalle nu-estado-nota-venta-local')).toContainText(
          'Pendiente de enviar',
        );
        await expect(
          d.getByRole('button', { name: 'Emitir nota de venta', exact: true }),
        ).toBeEnabled();
        await p.pagina.reload();
        await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible({
          timeout: 30000,
        });
        await d.getByRole('button', { name: 'Editar borrador', exact: true }).click();
        const editor = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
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
          cliente.query('SELECT count(*) FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
        );
        assert.equal(vacia.rows[0].count, '0');
        await p.contexto.setOffline(false);
        await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
        await expect
          .poll(
            async () => {
              const r = await enEmpresa(p.cuenta.id, () =>
                cliente.query('SELECT id,notas,total FROM nota_venta WHERE empresa_id=$1', [
                  p.cuenta.id,
                ]),
              );
              return r.rows.length === 1 && r.rows[0].id === id ? r.rows[0].notas : null;
            },
            { timeout: 30000 },
          )
          .toBe('Edición guardada después de reiniciar sin conexión.');
        await expect(d.getByRole('heading', { name: 'NV-000001', exact: true })).toBeVisible();
        await expect(d.locator('nu-nota-venta-detalle nu-estado-nota-venta-local')).toBeHidden();
        await d.getByRole('button', { name: 'Emitir nota de venta', exact: true }).click();
        await p.pagina
          .getByRole('alertdialog')
          .getByRole('button', { name: 'Emitir nota de venta', exact: true })
          .click();
        await expect(d.locator('nu-nota-venta-detalle > header > nu-estado-etiqueta')).toHaveText(
          'emitida',
        );
        const r = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT id,total FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
        );
        assert.deepEqual(r.rows, [{ id, total: '156.60' }]);
        assert.deepEqual(errores, []);
      } finally {
        await p.cerrar();
      }
    },
  );
