import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { idSchema } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { nuevo, sembrar } from './ui-notas-venta-local-prueba.mjs';

/** @param {import('@playwright/test').Page} pagina */
async function cola(pagina) {
  return pagina.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const abrir = globalThis.indexedDB.open('nu-datos');
        abrir.onerror = () => reject(abrir.error);
        abrir.onsuccess = () => {
          const db = abrir.result,
            t = db.transaction('outbox', 'readonly'),
            r = t.objectStore('outbox').getAll();
          t.oncomplete = () => {
            db.close();
            resolve(r.result.filter((f) => f.entidad === 'nota_venta').map((f) => f.op_id));
          };
          t.onerror = () => {
            db.close();
            reject(t.error);
          };
        };
      }),
  );
}
test(
  'la PWA recupera una respuesta sync perdida después de reiniciar sin duplicar nota ni folio',
  { timeout: 180000 },
  async () => {
    let cortar = false,
      envios = 0,
      recuperar = false;
    let desconectar = async () => {};
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'inicio', {
      serviceWorkers: 'allow',
      cortarRespuestaApi: async (ruta, codigo) => {
        if (cortar && ruta === '/api/v1/sync/push' && codigo === 200) {
          envios++;
          // El navegador puede reintentar el transporte; ninguna respuesta llega antes de recuperar.
          if (!recuperar) {
            await desconectar();
            return true;
          }
        }
        return false;
      },
    });
    desconectar = () => p.contexto.setOffline(true);
    try {
      await sembrar(p);
      const f = await nuevo(p);
      await f.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
      const d = p.pagina.locator('nu-nota-venta').filter({ visible: true });
      await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible();
      const id = idSchema.parse(new URL(p.pagina.url()).pathname.split('/').at(-1)),
        antes = await cola(p.pagina);
      cortar = true;
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect.poll(() => envios > 0, { timeout: 30000 }).toBe(true);
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      await expect(d.getByRole('heading', { name: 'Borrador local', exact: true })).toBeVisible({
        timeout: 30000,
      });
      assert.deepEqual(await cola(p.pagina), antes);
      const creada = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT id,folio FROM nota_venta WHERE empresa_id=$1', [p.cuenta.id]),
      );
      assert.deepEqual(creada.rows, [{ id, folio: 'NV-000001' }]);
      recuperar = true;
      await p.contexto.setOffline(false);
      await d.getByRole('button', { name: 'Actualizar nota', exact: true }).click();
      await expect(d.getByRole('heading', { name: 'NV-000001', exact: true })).toBeVisible({
        timeout: 30000,
      });
      await expect(d.locator('nu-nota-venta-detalle nu-estado-nota-venta-local')).toBeHidden({
        timeout: 30000,
      });
      assert.deepEqual(await cola(p.pagina), []);
      assert.ok(envios >= 2);
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT id,folio,estado,total,saldo,(SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1) movimientos FROM nota_venta WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.deepEqual(r.rows, [
        {
          id,
          folio: 'NV-000001',
          estado: 'borrador',
          total: '156.60',
          saldo: '0.00',
          movimientos: 0,
        },
      ]);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'Contador conserva lectura tras reinicio y no abre captura ni crea cola sin red',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(768, 1024, 'light', 'contador', 'negocio', {
      serviceWorkers: 'allow',
    });
    try {
      await p.pagina.goto(p.base + '/ventas/notas-venta');
      await expect(
        p.pagina.getByRole('heading', { name: 'Notas de venta', exact: true }),
      ).toBeVisible();
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      await expect(
        p.pagina.getByRole('heading', { name: 'Notas de venta', exact: true }),
      ).toBeVisible({ timeout: 30000 });
      await expect(
        p.pagina.getByRole('button', { name: 'Nueva nota de venta', exact: true }),
      ).toHaveCount(0);
      await p.pagina.goto(p.base + '/ventas/notas-venta/nueva');
      await expect(
        p.pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
      ).toBeVisible();
      assert.deepEqual(await cola(p.pagina), []);
    } finally {
      await p.cerrar();
    }
  },
);
