import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { nuevo, sembrar, revisar } from './ui-notas-venta-local-prueba.mjs';

test(
  'el cliente abre su nota de venta completa y el conflicto conserva la propuesta para revisión',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
      const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(d.getByRole('heading', { name: 'NV-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await d.getByRole('link', { name: 'Consultar cliente', exact: true }).click();
      await p.pagina.locator('ion-segment-button[value="documentos"]').click();
      await p.pagina.locator('nu-consulta-cliente ion-select[label="Tipo de documento"]').click();
      await p.pagina.getByRole('radio', { name: 'Notas de venta', exact: true }).click();
      await expect(
        p.pagina.getByText('NV-000001', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await p.pagina.goto(p.base + '/ventas/notas-venta/' + id);
      await d.getByRole('button', { name: 'Editar borrador', exact: true }).click();
      const editor = p.pagina.locator('nu-nota-venta-formulario').filter({ visible: true });
      await editor
        .getByRole('textbox', { name: 'Notas', exact: true })
        .fill('Propuesta privada conservada.');
      await p.contexto.setOffline(true);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE nota_venta SET notas='Cambio confirmado en otro dispositivo.' WHERE id=$1",
          [id],
        ),
      );
      await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(d.getByText('Propuesta privada conservada.', { exact: true })).toBeVisible();
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(d.locator('nu-nota-venta-detalle nu-estado-nota-venta-local')).toContainText(
        'Pendiente por revisar',
        { timeout: 30000 },
      );
      await expect(d.getByRole('button', { name: 'Editar borrador', exact: true })).toHaveCount(0);
      await expect(
        d.getByText('Cambio confirmado en otro dispositivo.', { exact: true }),
      ).toBeVisible();
      const propuesta = await p.pagina.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const abrir = globalThis.indexedDB.open('nu-datos');
            abrir.onerror = () => reject(abrir.error);
            abrir.onsuccess = () => {
              const db = abrir.result,
                t = db.transaction('outbox', 'readonly'),
                o = t.objectStore('outbox').getAll();
              t.oncomplete = () => {
                db.close();
                resolve(
                  o.result
                    .filter((f) => f.entidad === 'nota_venta')
                    .map((f) => f.datos.captura.notas),
                );
              };
              t.onerror = () => {
                db.close();
                reject(t.error);
              };
            };
          }),
      );
      assert.deepEqual(propuesta, ['Propuesta privada conservada.']);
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
            'nu-nota-venta',
            (tema === 'light' ? 'claro' : 'oscuro') + '-' + width + 'x' + height,
            'T6.6s9b',
          );
        }
      await d.getByRole('link', { name: 'Revisar cambios pendientes', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Sincronización', exact: true }),
      ).toBeVisible();
      await expect(
        p.pagina.getByText('Editar nota de venta', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await expect(
        p.pagina
          .getByText(
            'El registro cambió en otro dispositivo. Se conserva la copia del servidor y tu propuesta.',
            { exact: true },
          )
          .filter({ visible: true }),
      ).toBeVisible();
      await expect(
        p.pagina.getByRole('button', { name: 'Volver a intentar', exact: true }),
      ).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
