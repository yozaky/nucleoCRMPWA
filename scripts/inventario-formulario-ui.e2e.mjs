import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { productosStock } from './inventario-api-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function abrir(p) {
  await productosStock(p);
  await p.pagina.goto(p.base + '/inventario');
  const lista = p.pagina.locator('nu-existencias');
  await lista.getByRole('button', { name: 'Sincronizar', exact: true }).click();
  await expect(lista.getByRole('status').filter({ hasText: 'producto encontrado' })).toHaveText(
    '1 producto encontrado',
    { timeout: 20000 },
  );
  await lista.getByRole('link', { name: 'Registrar movimiento', exact: true }).click();
  const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
  await expect(f.getByRole('button', { name: 'Registrar movimiento', exact: true })).toBeEnabled();
  return f;
}
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {'entrada'|'salida'|'merma'} tipo @param {string} cantidad */
async function llenar(p, tipo, cantidad) {
  const f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
  if (tipo !== 'entrada') {
    await f.locator('ion-select[label="Tipo de movimiento"]').click();
    await p.pagina
      .getByRole('radio', { name: tipo === 'salida' ? 'Salida' : 'Merma', exact: true })
      .click();
  }
  await f.locator('ion-select[label="Producto"]').click();
  await p.pagina
    .getByRole('radio', { name: 'Artículo sintético 000 · SINT-000', exact: true })
    .click();
  await f.getByLabel('Cantidad', { exact: true }).fill(cantidad);
  await f
    .getByRole('textbox', { name: 'Motivo', exact: true })
    .fill('Captura sintética de ' + tipo);
  return f;
}
test(
  'entradas, salidas y mermas con motivo, costo autorizado y capturas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await abrir(p);
      let f = await llenar(p, 'entrada', '5.001');
      await f.getByLabel('Costo unitario (opcional)', { exact: true }).fill('2.01');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          await p.pagina.setViewportSize({ width: width ?? 375, height: height ?? 812 });
          await p.pagina.emulateMedia({ colorScheme: tema });
          const ayuda = f.getByRole('button', { name: 'Ayuda sobre Cantidad', exact: true });
          const cantidad = f.getByLabel('Cantidad', { exact: true });
          await ayuda.click();
          await expect(cantidad).toHaveAccessibleDescription(/salida de 3 piezas/);
          await revisarPago(
            p.pagina,
            'nu-movimiento-formulario',
            'T-UX.9h',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
          if (process.argv.includes('--capturas')) {
            await f.getByText(/Para una salida de 3 piezas/).scrollIntoViewIfNeeded();
            await p.pagina.screenshot({
              path: path.join(
                RAIZ_REPOSITORIO,
                'docs/capturas/T-UX.9h',
                `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}-cantidad.png`,
              ),
              animations: 'disabled',
            });
          }
          await cantidad.focus();
          await p.pagina.keyboard.press('Escape');
          await expect(ayuda).toBeFocused();
        }
      await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      for (const [tipo, cantidad] of /** @type {const} */ ([
        ['salida', '0.001'],
        ['merma', '1.000'],
      ])) {
        await f.getByRole('button', { name: 'Nueva captura', exact: true }).click();
        f = await llenar(p, tipo, cantidad);
        await expect(f.getByLabel('Costo unitario (opcional)', { exact: true })).toHaveCount(0);
        await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
        await p.pagina
          .getByRole('button', {
            name: tipo === 'salida' ? 'Registrar salida' : 'Registrar merma',
            exact: true,
          })
          .click();
        await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      }
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT cantidad::text,(SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1) movimientos FROM existencia WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.deepEqual(r.rows, [{ cantidad: '4.000', movimientos: 3 }]);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'respuesta perdida, recarga y confirmación del mismo intento sin otro envío',
  { timeout: 120000 },
  async () => {
    let cortar = false;
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio', {
      cortarRespuestaApi: (ruta, codigo) => {
        if (ruta.endsWith('/inventario/entradas') && codigo === 201) {
          cortar = true;
          return true;
        }
        return cortar && ruta.endsWith('/inventario/comprobar') && codigo === 200;
      },
    });
    /** @type {string[]} */ const claves = [];
    p.pagina.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/inventario/entradas'))
        claves.push(r.headers()['idempotency-key'] ?? '');
    });
    try {
      await abrir(p);
      let f = await llenar(p, 'entrada', '0.001');
      await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
      await expect(f.getByRole('alert')).toBeVisible();
      await p.pagina.reload();
      f = p.pagina.locator('nu-movimiento-formulario').filter({ visible: true });
      await expect(f.getByText('Hay una captura por comprobar.', { exact: false })).toBeVisible();
      cortar = false;
      await f.getByRole('button', { name: 'Comprobar registro', exact: true }).click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      assert.equal(claves.length, 1);
      assert.ok(claves[0]);
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT cantidad::text,(SELECT count(*)::int FROM movimiento_inventario WHERE empresa_id=$1) movimientos FROM existencia WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.deepEqual(r.rows, [{ cantidad: '0.001', movimientos: 1 }]);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'caja corrige una salida rechazada conservando clave y sin capturar costos',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'caja_almacen', 'negocio');
    /** @type {string[]} */ const claves = [];
    p.pagina.on('request', (r) => {
      if (r.method() === 'POST' && /\/inventario\/(entradas|salidas)$/.test(r.url()))
        claves.push(r.headers()['idempotency-key'] ?? '');
    });
    try {
      await abrir(p);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE empresa SET permite_stock_negativo=false WHERE id=$1', [p.cuenta.id]),
      );
      const f = await llenar(p, 'salida', '1.000');
      await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
      await p.pagina.getByRole('button', { name: 'Registrar salida', exact: true }).click();
      await expect(f.getByRole('alert')).toBeVisible();
      await f.getByRole('button', { name: 'Corregir captura', exact: true }).click();
      await expect(f.getByRole('status')).toHaveText(
        'Corrige la captura. Se conservará el mismo intento.',
      );
      await f.locator('ion-select[label="Tipo de movimiento"]').click();
      await p.pagina.getByRole('radio', { name: 'Entrada', exact: true }).click();
      await f.getByLabel('Cantidad', { exact: true }).fill('0.001');
      await expect(f.getByLabel('Costo unitario (opcional)', { exact: true })).toHaveCount(0);
      await f.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
      await expect(f.getByRole('status')).toHaveText('Movimiento registrado.');
      assert.equal(claves.length, 2);
      assert.equal(claves[0], claves[1]);
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT cantidad::text,costo_unitario::text FROM movimiento_inventario WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      assert.deepEqual(r.rows, [{ cantidad: '0.001', costo_unitario: null }]);
    } finally {
      await p.cerrar();
    }
  },
);
for (const rol of /** @type {const} */ (['vendedor', 'contador']))
  test('el formulario no ofrece registrar a ' + rol, { timeout: 90000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'light', rol, 'negocio');
    try {
      await p.pagina.goto(p.base + '/inventario/movimientos/nuevo');
      const f = p.pagina.locator('nu-movimiento-formulario');
      await expect(
        f.getByText('Tu acceso actual permite consultar.', { exact: false }),
      ).toBeVisible();
      await expect(
        f.getByRole('button', { name: 'Registrar movimiento', exact: true }),
      ).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  });
