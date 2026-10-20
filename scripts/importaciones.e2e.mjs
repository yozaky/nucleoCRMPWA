import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { iniciarWorkerImportaciones } from './worker-importaciones-prueba.mjs';
import './storage-imagen-prueba.mjs';
const csv =
  'Nombre,Correo\n' +
  Array.from(
    { length: 200 },
    (_, i) =>
      `Cliente sintético ${i},${i % 20 === 0 ? 'correo inválido' : `cliente${i}@example.invalid`}`,
  ).join('\n') +
  '\n';
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} c @param {string} contenido @param {'clientes'|'productos'} tipo */
async function revisar(c, contenido = csv, tipo = 'clientes') {
  const p = c.pagina;
  await p.goto(`${c.base}/importar`);
  const v = p.locator('nu-importaciones');
  if (tipo === 'productos') {
    await v.locator('ion-select').click();
    await p.getByRole('radio', { name: 'Productos', exact: true }).click();
    await expect(p.locator('ion-popover')).toHaveCount(0);
  }
  await v
    .getByLabel('Archivo CSV o Excel', { exact: true })
    .setInputFiles({ name: 'datos.csv', mimeType: 'text/csv', buffer: Buffer.from(contenido) });
  await v.getByRole('button', { name: 'Revisar archivo', exact: true }).click();
  await v.getByRole('button', { name: 'Validar archivo', exact: true }).click();
  await expect.poll(() => new URL(p.url()).searchParams.get('id')).not.toBeNull();
  const id = new URL(p.url()).searchParams.get('id');
  assert.ok(id);
  await iniciarWorkerImportaciones();
  await expect
    .poll(
      async () => {
        const r = await enEmpresa(c.cuenta.id, () =>
          cliente.query('SELECT estado FROM importacion WHERE empresa_id=$1 AND id=$2', [
            c.cuenta.id,
            id,
          ]),
        );
        return r.rows[0]?.estado;
      },
      { timeout: 25000 },
    )
    .toBe('validada');
  await v.getByRole('button', { name: 'Actualizar revisión', exact: true }).click();
  await expect(v.locator('.estado-importacion')).toHaveText('Archivo validado.');
  return { v, id };
}
/** @param {import('@playwright/test').Page} p */
async function confirmar(p) {
  await p
    .locator('nu-importaciones')
    .getByRole('button', { name: 'Continuar a aplicación', exact: true })
    .click();
  await p.getByRole('button', { name: 'Aplicar importación', exact: true }).click();
}
/** @param {string} empresa */
async function conteo(empresa) {
  const r = await enEmpresa(empresa, () =>
    cliente.query(
      "SELECT count(*)::int AS total,count(DISTINCT nombre)::int AS nombres,count(*) FILTER(WHERE origen='importacion')::int AS importados FROM cliente WHERE empresa_id=$1",
      [empresa],
    ),
  );
  return r.rows[0];
}
for (const color of /** @type {const} */ (['light', 'dark']))
  for (const [w, h] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(`importación completa real ${w} ${color}`, { timeout: 180000 }, async () => {
      const c = await abrirCatalogo(w, h, color, 'dueno', 'inicio');
      try {
        const p = c.pagina;
        const { v } = await revisar(c);
        await expect(v.locator('.conteos dd')).toHaveText(['200', '190', '10']);
        const continuar = v.getByRole('button', { name: 'Continuar a aplicación', exact: true });
        await c.contexto.setOffline(true);
        await expect(continuar).toBeDisabled();
        await c.contexto.setOffline(false);
        await continuar.click();
        await expect(p.getByRole('alertdialog')).toContainText('190');
        await p.getByRole('button', { name: 'Volver a la revisión', exact: true }).click();
        assert.equal((await conteo(c.cuenta.id)).total, 0);
        if (w === 1280 && color === 'light')
          await p.route('**/api/v1/importaciones/*/aplicar', async (route) => {
            const r = await route.fetch();
            assert.equal(r.status(), 200);
            const repetida = await route.fetch();
            assert.equal(repetida.status(), 200);
            assert.equal((await repetida.json()).estado, 'aplicada');
            await route.fulfill({ response: r });
          });
        if (w === 375 && color === 'dark')
          await p.route(
            '**/api/v1/importaciones/*/aplicar',
            async (route) => {
              const r = await route.fetch();
              assert.equal(r.status(), 200);
              await route.abort('failed');
            },
            { times: 1 },
          );
        if (w === 1280 && color === 'dark') {
          await enEmpresa(c.cuenta.id, () =>
            cliente.query(
              "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor,motivo) SELECT empresa_id,id,'limite','clientes',189,'Cuota sintética del E2E' FROM suscripcion WHERE empresa_id=$1",
              [c.cuenta.id],
            ),
          );
          await confirmar(p);
          await expect(v.getByRole('alert')).toContainText('plan no tiene espacio');
          assert.equal((await conteo(c.cuenta.id)).total, 0);
          await enEmpresa(c.cuenta.id, () =>
            cliente.query(
              "UPDATE suscripcion_ajuste SET valor=190 WHERE empresa_id=$1 AND tipo='limite' AND clave='clientes'",
              [c.cuenta.id],
            ),
          );
          await v.getByRole('button', { name: 'Actualizar revisión', exact: true }).click();
          await expect(continuar).toBeEnabled();
        }
        await confirmar(p);
        if (w === 375 && color === 'dark') {
          await expect(v.getByRole('alert')).toContainText('No se pudo confirmar');
          await expect(continuar).toBeDisabled();
          await v.getByRole('button', { name: 'Actualizar revisión', exact: true }).click();
        }
        await expect(v.locator('.estado-importacion')).toHaveText('Importación aplicada.');
        await expect(v.locator('.resultado-aplicacion')).toContainText('190 clientes');
        await expect(continuar).toHaveCount(0);
        assert.deepEqual(await conteo(c.cuenta.id), { total: 190, nombres: 190, importados: 190 });
        await p.unrouteAll({ behavior: 'wait' });
        await p.reload();
        await expect(v.locator('.estado-importacion')).toHaveText('Importación aplicada.');
        assert.equal((await conteo(c.cuenta.id)).total, 190);
        await revisarCatalogo(p, 'nu-importaciones', 'T4.6c', `resultado-${w}-${color}`);
        await v.getByRole('link', { name: 'Ver clientes', exact: true }).click();
        const lista = p.locator('nu-clientes').filter({ visible: true });
        await lista
          .getByRole('searchbox', { name: 'Buscar clientes', exact: true })
          .fill('Cliente sintético 199');
        await expect(
          lista.getByText('Cliente sintético 199', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
      } finally {
        await c.cerrar();
      }
    });
for (const rol of /** @type {const} */ (['vendedor', 'caja_almacen', 'contador']))
  test(`importar denegado para ${rol} con plan activo`, { timeout: 120000 }, async () => {
    const c = await abrirCatalogo(1280, 800, 'light', rol, 'inicio');
    try {
      await c.pagina.goto(`${c.base}/importar`);
      await expect(
        c.pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
      ).toBeVisible();
    } finally {
      await c.cerrar();
    }
  });
test(
  'no permite aplicar sin filas válidas y aplica un producto exacto',
  { timeout: 180000 },
  async () => {
    const c = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      const primero = await revisar(c, 'Nombre,Correo\nCliente sintético,correo inválido\n');
      await expect(
        primero.v.getByText(
          'No hay filas válidas para agregar. Corrige el archivo original y crea otra importación.',
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        primero.v.getByRole('button', { name: 'Continuar a aplicación', exact: true }),
      ).toHaveCount(0);
      const segundo = await revisar(
        c,
        'nombre,precio_venta,sku\nProducto sintético,0.01,00001\n',
        'productos',
      );
      await confirmar(c.pagina);
      await expect(segundo.v.locator('.estado-importacion')).toHaveText('Importación aplicada.');
      await expect(segundo.v.locator('.resultado-aplicacion')).toContainText('1 producto');
      const r = await enEmpresa(c.cuenta.id, () =>
        cliente.query('SELECT precio_venta::text,sku FROM producto WHERE empresa_id=$1', [
          c.cuenta.id,
        ]),
      );
      assert.equal(r.rowCount, 1);
      assert.equal(r.rows[0].precio_venta, '0.01');
      assert.equal(r.rows[0].sku, '00001');
    } finally {
      await c.cerrar();
    }
  },
);
