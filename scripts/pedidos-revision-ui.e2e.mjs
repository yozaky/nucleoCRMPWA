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
  'el cliente abre su pedido completo y el conflicto conserva la propuesta para revisión',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-pedido').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
      const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1));
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await expect(d.getByRole('heading', { name: 'PED-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await d.getByRole('link', { name: 'Consultar cliente', exact: true }).click();
      await p.pagina.locator('ion-segment-button[value="documentos"]').click();
      await p.pagina.locator('nu-consulta-cliente ion-select[label="Tipo de documento"]').click();
      await p.pagina.getByRole('radio', { name: 'Pedidos', exact: true }).click();
      await expect(
        p.pagina.getByText('PED-000001', { exact: true }).filter({ visible: true }),
      ).toBeVisible();
      await p.pagina.goto(p.base + '/ventas/pedidos/' + id);
      await d.getByRole('link', { name: 'Editar borrador', exact: true }).click();
      const editor = p.pagina.locator('nu-pedido-formulario').filter({ visible: true });
      await editor
        .getByRole('textbox', { name: 'Notas', exact: true })
        .fill('Propuesta privada conservada.');
      await p.contexto.setOffline(true);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE pedido SET notas='Cambio confirmado en otro dispositivo.' WHERE id=$1",
          [id],
        ),
      );
      await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      await expect(d.getByText('Propuesta privada conservada.', { exact: true })).toBeVisible();
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar pedido', exact: true }).click();
      await expect(d.locator('nu-pedido-detalle nu-estado-pedido-local')).toContainText(
        'Pendiente por revisar',
        { timeout: 30000 },
      );
      await expect(d.getByRole('link', { name: 'Editar borrador', exact: true })).toHaveCount(0);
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
                  o.result.filter((f) => f.entidad === 'pedido').map((f) => f.datos.captura.notas),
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
            'nu-pedido',
            (tema === 'light' ? 'claro' : 'oscuro') + '-' + width + 'x' + height,
            'T6.3i19b',
          );
        }
      await d.getByRole('link', { name: 'Revisar cambios pendientes', exact: true }).click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Sincronización', exact: true }),
      ).toBeVisible();
      await expect(
        p.pagina.getByText('Editar pedido', { exact: true }).filter({ visible: true }),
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
