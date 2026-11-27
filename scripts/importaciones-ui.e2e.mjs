import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import path from 'node:path';
import { createRequire } from 'node:module';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/node_modules/exceljs', {with:{'resolution-mode':'require'}})} */ const ExcelJS =
  requireApi('exceljs');
test(
  'inspecciona xlsx real y rechaza contenido falso sin conservar el archivo',
  { timeout: 120000 },
  async () => {
    const c = await abrirCatalogo(1280, 800, 'light', 'dueno', 'inicio');
    try {
      const p = c.pagina;
      await p.goto(`${c.base}/importar`);
      const v = p.locator('nu-importaciones');
      const input = v.getByLabel('Archivo CSV o Excel', { exact: true });
      await input.setInputFiles({
        name: 'falso.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('%PDF-1.7\ncontenido sintético\n'),
      });
      await v.getByRole('button', { name: 'Revisar archivo', exact: true }).click();
      await expect(v.getByRole('alert')).toBeVisible();
      const libro = new ExcelJS.Workbook();
      const hoja = libro.addWorksheet('Clientes');
      hoja.addRow(['Nombre', 'Correo']);
      hoja.addRow(['Cliente sintético', 'xlsx@example.invalid']);
      await input.setInputFiles({
        name: 'clientes.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(await libro.xlsx.writeBuffer()),
      });
      await v.getByRole('button', { name: 'Revisar archivo', exact: true }).click();
      await expect(v.getByRole('status')).toHaveText('1 fila de datos · XLSX');
      const r = await enEmpresa(c.cuenta.id, () =>
        cliente.query('SELECT count(*)::int AS total FROM archivo WHERE empresa_id=$1', [
          c.cuenta.id,
        ]),
      );
      assert.equal(r.rows[0].total, 0);
    } finally {
      await c.cerrar();
    }
  },
);
for (const color of /** @type {const} */ (['light', 'dark']))
  for (const [w, h] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(`archivo de importación real ${w} ${color}`, { timeout: 120000 }, async () => {
      const c = await abrirCatalogo(w, h, color, 'dueno', 'inicio');
      try {
        const p = c.pagina;
        await p.goto(`${c.base}/importar`);
        const v = p.locator('nu-importaciones');
        await expect(v.getByRole('heading', { name: 'Importar datos', exact: true })).toBeVisible();
        await expect(
          v.getByRole('button', { name: 'Elegir archivo', exact: true }),
        ).toHaveAccessibleDescription(/5 MB.*10,000 filas/);
        const descarga = p.waitForEvent('download');
        await v.getByRole('button', { name: 'Descargar plantilla CSV', exact: true }).click();
        const d = await descarga;
        assert.equal(d.suggestedFilename(), 'plantilla-clientes.csv');
        const ruta = await d.path();
        assert.ok(ruta);
        const contenido = await readFile(ruta, 'utf8');
        assert.match(contenido, /nombre/);
        assert.doesNotMatch(contenido, /rfc/);
        const input = v.getByLabel('Archivo CSV o Excel', { exact: true });
        await input.setInputFiles({
          name: 'imagen.png',
          mimeType: 'image/png',
          buffer: Buffer.from('x'),
        });
        await expect(v.getByRole('alert')).toContainText('CSV UTF-8 o xlsx');
        await input.setInputFiles({
          name: 'clientes.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(
            'Nombre,Correo\nCliente sintético,cliente@example.invalid\nOtro cliente,otro@example.invalid\n',
          ),
        });
        await c.contexto.setOffline(true);
        await expect(
          v.getByRole('button', { name: 'Revisar archivo', exact: true }),
        ).toBeDisabled();
        await c.contexto.setOffline(false);
        await v.getByRole('button', { name: 'Revisar archivo', exact: true }).click();
        await expect(v.getByRole('status').filter({ hasText: 'filas de datos' })).toHaveText(
          '2 filas de datos · CSV',
        );
        await expect(
          v.getByRole('status').filter({ hasText: '2 de 2 columnas relacionadas' }),
        ).toBeVisible();
        await expect(v.locator('[aria-current="step"]')).toHaveText(/Columnas/);
        await expect(
          v.getByRole('group', { name: 'Relaciona las columnas' }),
        ).toHaveAccessibleDescription(/Asigna Nombre/);
        const cuentas = await enEmpresa(c.cuenta.id, () =>
          cliente.query(
            'SELECT (SELECT count(*)::int FROM importacion WHERE empresa_id=$1) AS importaciones,(SELECT count(*)::int FROM archivo WHERE empresa_id=$1) AS archivos',
            [c.cuenta.id],
          ),
        );
        assert.equal(cuentas.rows[0].importaciones, 0);
        assert.equal(cuentas.rows[0].archivos, 0);
        await revisarPago(p, 'nu-importaciones', 'T-UX.9k', `${w}-${color}`);
      } finally {
        await c.cerrar();
      }
    });
test('plan Gratis no descarga el asistente de importación', { timeout: 120000 }, async () => {
  const c = await abrirCatalogo(1280, 800, 'light');
  try {
    await c.pagina.goto(`${c.base}/importar`);
    await expect(
      c.pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
    ).toBeVisible();
  } finally {
    await c.cerrar();
  }
});
