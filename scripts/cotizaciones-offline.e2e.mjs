import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { sembrar, nuevo, revisar } from './ui-cotizaciones-prueba.mjs';

test(
  'un fallo del almacén conserva la captura, revierte la cola y permite volver a intentar',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const formulario = await nuevo(p);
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
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(formulario.getByRole('alert')).toHaveText(
        'No se pudo guardar en este dispositivo. Revisa el espacio disponible y vuelve a intentar.',
      );
      await expect(
        formulario.getByRole('textbox', { name: 'Condiciones', exact: true }),
      ).toHaveValue('Entrega en tres días.');
      await expect(
        formulario.getByRole('button', { name: 'Guardar borrador', exact: true }),
      ).toBeEnabled();
      const conteos = await p.pagina.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const abrir = globalThis.indexedDB.open('nu-datos');
            abrir.onerror = () => reject(abrir.error);
            abrir.onsuccess = () => {
              const db = abrir.result,
                t = db.transaction(['cotizacion', 'outbox'], 'readonly'),
                c = t.objectStore('cotizacion').count(),
                o = t.objectStore('outbox').count();
              t.oncomplete = () => {
                db.close();
                resolve({ cotizaciones: c.result, pendientes: o.result });
              };
              t.onerror = () => {
                db.close();
                reject(t.error);
              };
            };
          }),
      );
      assert.deepEqual(conteos, { cotizaciones: 0, pendientes: 0 });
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
            'nu-cotizacion-formulario',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T6.5n11b',
          );
        }
      await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(p.pagina.getByRole('heading', { name: 'COT-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      const filas = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT count(*) FROM cotizacion WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.equal(filas.rows[0].count, '1');
    } finally {
      await p.cerrar();
    }
  },
);

for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark']))
    test(
      `borrador persistente, PDF y conversión ${width} ${tema}`,
      { timeout: 180000 },
      async () => {
        const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio', {
          serviceWorkers: 'allow',
        });
        /** @type {string[]} */ const errores = [];
        p.pagina.on('pageerror', (e) => errores.push(e.message));
        try {
          await sembrar(p);
          const formulario = await nuevo(p);
          await expect(
            formulario.getByRole('button', { name: 'Ver PDF de captura', exact: true }),
          ).toBeEnabled({ timeout: 30000 });
          await formulario
            .getByRole('textbox', { name: 'Notas internas', exact: true })
            .fill('RESERVADO SINTETICO');
          await p.contexto.setOffline(true);
          await formulario.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
          let detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
          await expect(
            detalle.getByRole('heading', { name: 'Borrador local', exact: true }),
          ).toBeVisible();
          const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
          await expect(
            detalle.locator('nu-cotizacion-detalle nu-estado-cotizacion-local'),
          ).toContainText('Pendiente de enviar');
          const vacia = await enEmpresa(p.cuenta.id, () =>
            cliente.query('SELECT count(*) FROM cotizacion WHERE empresa_id=$1', [p.cuenta.id]),
          );
          assert.equal(vacia.rows[0].count, '0');
          await detalle.getByRole('button', { name: 'Ver PDF', exact: true }).click();
          const visor = p.pagina.locator('nu-lector-pdf');
          await expect(visor.getByText('Texto de la página 1', { exact: true })).toBeVisible({
            timeout: 30000,
          });
          await visor.getByText('Texto de la página 1', { exact: true }).click();
          await expect(visor.locator('pre')).toContainText('Borrador guardado en este dispositivo');
          await expect(visor.locator('pre')).toContainText('Papelería sintética');
          await expect(visor.locator('pre')).not.toContainText('RESERVADO');
          await p.pagina
            .locator('ion-modal')
            .getByRole('button', { name: 'Cerrar', exact: true })
            .click();
          await expect(p.pagina.locator('ion-modal')).toHaveCount(0);
          await p.pagina.reload();
          detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
          await expect(
            detalle.getByRole('heading', { name: 'Borrador local', exact: true }),
          ).toBeVisible({ timeout: 30000 });
          assert.equal(new URL(p.pagina.url()).pathname, '/ventas/cotizaciones/' + id);
          await revisar(
            p.pagina,
            'nu-cotizacion',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T6.5n11a',
          );
          await detalle.getByRole('button', { name: 'Editar borrador', exact: true }).click();
          const editor = p.pagina.locator('nu-cotizacion-formulario').filter({ visible: true });
          const condiciones = editor.getByRole('textbox', { name: 'Condiciones', exact: true });
          await expect(condiciones).toHaveValue('Entrega en tres días.');
          await condiciones.fill('Edición guardada después de reiniciar sin conexión.');
          await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
          detalle = p.pagina.locator('nu-cotizacion').filter({ visible: true });
          await expect(
            detalle.getByText('Edición guardada después de reiniciar sin conexión.', {
              exact: true,
            }),
          ).toBeVisible();
          await p.contexto.setOffline(false);
          await detalle.getByRole('button', { name: 'Actualizar cotización', exact: true }).click();
          await expect
            .poll(
              async () => {
                const r = await enEmpresa(p.cuenta.id, () =>
                  cliente.query('SELECT id,condiciones FROM cotizacion WHERE empresa_id=$1', [
                    p.cuenta.id,
                  ]),
                );
                return r.rows.length === 1 && r.rows[0].id === id ? r.rows[0].condiciones : null;
              },
              { timeout: 30000 },
            )
            .toBe('Edición guardada después de reiniciar sin conexión.');
          await expect(
            detalle.getByRole('heading', { name: 'COT-000001', exact: true }),
          ).toBeVisible();
          await expect(
            detalle.locator('nu-cotizacion-detalle nu-estado-cotizacion-local'),
          ).toBeHidden();
          for (const accion of ['Marcar enviada', 'Registrar aceptación']) {
            await detalle.getByRole('button', { name: accion, exact: true }).click();
            await p.pagina
              .getByRole('alertdialog')
              .getByRole('button', { name: accion, exact: true })
              .click();
            await expect(p.pagina.getByRole('alertdialog')).toHaveCount(0);
            await expect(detalle.locator('nu-estado-etiqueta')).toHaveText(
              accion === 'Marcar enviada' ? 'enviada' : 'aceptada',
            );
          }
          const convertir = tema === 'light' ? 'Crear pedido' : 'Crear nota de venta';
          await detalle.getByRole('button', { name: convertir, exact: true }).click();
          await p.pagina
            .getByRole('alertdialog')
            .getByRole('button', { name: convertir, exact: true })
            .click();
          await expect(
            p.pagina.getByRole('heading', {
              name: tema === 'light' ? 'PED-000001' : 'NV-000001',
              exact: true,
            }),
          ).toBeVisible();
          assert.deepEqual(errores, []);
        } catch (e) {
          console.log('Fallo de cotización persistente', {
            errores,
            avisos: await p.pagina.locator('[role="alert"]').allTextContents(),
          });
          throw e;
        } finally {
          await p.cerrar();
        }
      },
    );
