import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { iniciarWorkerImportaciones } from './worker-importaciones-prueba.mjs';
import './storage-imagen-prueba.mjs';
const csv =
  'Nombre del negocio,Correo\n' +
  Array.from(
    { length: 14 },
    (_, i) => `Cliente sintético ${i},${i < 3 ? `cliente${i}@example.invalid` : 'correo inválido'}`,
  ).join('\n') +
  '\n';
for (const color of /** @type {const} */ (['light', 'dark']))
  for (const [w, h] of /** @type {const} */ ([
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]))
    test(`mapeo y revisión reales ${w} ${color}`, { timeout: 120000 }, async () => {
      const c = await abrirCatalogo(w, h, color, 'dueno', 'inicio');
      try {
        const p = c.pagina;
        await p.goto(`${c.base}/importar`);
        const v = p.locator('nu-importaciones');
        await v
          .getByLabel('Archivo CSV o Excel', { exact: true })
          .setInputFiles({ name: 'clientes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
        await v.getByRole('button', { name: 'Revisar archivo', exact: true }).click();
        await expect(
          v.getByRole('heading', { name: 'Relaciona las columnas', exact: true }),
        ).toBeVisible();
        const validar = v.getByRole('button', { name: 'Validar archivo', exact: true });
        await expect(validar).toBeDisabled();
        await v.locator('ion-select').filter({ hasText: 'Columna: Nombre del negocio' }).click();
        await p.getByRole('radio', { name: 'Nombre', exact: true }).click();
        await expect(p.locator('ion-popover')).toHaveCount(0);
        await expect(validar).toBeEnabled();
        await v.locator('ion-select').filter({ hasText: 'Columna: Correo' }).click();
        await p.getByRole('radio', { name: 'Nombre', exact: true }).click();
        await expect(p.locator('ion-popover')).toHaveCount(0);
        await expect(validar).toBeDisabled();
        await v.locator('ion-select').filter({ hasText: 'Columna: Correo' }).click();
        await p.getByRole('radio', { name: 'Correo', exact: true }).click();
        await expect(p.locator('ion-popover')).toHaveCount(0);
        await expect(validar).toBeEnabled();
        await revisarCatalogo(p, 'nu-importaciones', 'T4.6b', `mapeo-${w}-${color}`);
        await validar.click();
        await expect(v.locator('.estado-importacion')).toHaveText(
          'Archivo cargado. Validación pendiente.',
        );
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
            { timeout: 20000 },
          )
          .toBe('validada');
        await v.getByRole('button', { name: 'Actualizar revisión', exact: true }).click();
        await expect(v.locator('.estado-importacion')).toHaveText('Archivo validado.');
        await expect(v.locator('.conteos dd')).toHaveText(['14', '3', '11']);
        await expect(v.locator('.errores li')).toHaveCount(10);
        await v.getByRole('button', { name: 'Más errores', exact: true }).click();
        await expect(v.locator('.errores li')).toHaveCount(1);
        await v.getByRole('button', { name: 'Errores anteriores', exact: true }).click();
        await expect(v.locator('.errores li')).toHaveCount(10);
        await expect(v.getByText('correo inválido', { exact: true })).toHaveCount(0);
        await p.reload();
        await expect(v.locator('.estado-importacion')).toHaveText('Archivo validado.');
        await expect(
          v.getByRole('heading', { name: 'Muestra del archivo', exact: true }),
        ).toBeVisible();
        await revisarCatalogo(p, 'nu-importaciones', 'T4.6b', `revision-${w}-${color}`);
        const guardados = await enEmpresa(c.cuenta.id, () =>
          cliente.query('SELECT count(*)::int AS clientes FROM cliente WHERE empresa_id=$1', [
            c.cuenta.id,
          ]),
        );
        assert.equal(guardados.rows[0].clientes, 0);
      } finally {
        await c.cerrar();
      }
    });
