import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';
import { sembrarPanel, abrirPanel } from './ui-panel-prueba.mjs';
for (const rol of /** @type {const} */ (['vendedor', 'contador']))
  test('vista del panel respeta el alcance de ' + rol, { timeout: 180000 }, async () => {
    const p = await abrirCatalogo(375, 812, 'light', rol, 'negocio');
    try {
      await sembrarPanel(p, true);
      const panel = await abrirPanel(p);
      await expect(panel.locator('.importe')).toHaveText('$156.60');
      if (rol === 'vendedor') {
        await expect(panel.getByRole('region', { name: 'Calendario de tareas' })).toBeVisible();
        await expect(panel.getByRole('status')).toContainText('Solo tus documentos.');
        await expect(panel.locator('nu-indicadores-panel')).toContainText('Solo tus tareas.');
      } else {
        await expect(panel.locator('nu-calendario-tareas')).toHaveCount(0);
        const fila = panel
          .locator('nu-indicadores-panel .indicador')
          .filter({ hasText: 'Tareas de hoy' });
        await expect(fila.locator('.indicador-valor')).toHaveText('No disponible');
        await expect(fila.getByRole('link')).toHaveCount(0);
        for (const tema of /** @type {const} */ (['light', 'dark']))
          for (const [width, height] of /** @type {const} */ ([
            [375, 812],
            [768, 1024],
            [1280, 800],
          ])) {
            await p.pagina.setViewportSize({ width, height });
            await p.pagina.emulateMedia({ colorScheme: tema });
            await revisarPago(p.pagina, 'nu-panel', 'T8.1q');
            await revisar(
              p.pagina,
              'nu-panel .seguimiento',
              `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
              'T8.1q',
            );
          }
      }
      await revisarPago(p.pagina, 'nu-panel', 'T8.1q');
    } finally {
      await p.cerrar();
    }
  });
for (const [rol, plan] of /** @type {const} */ ([
  ['dueno', 'inicio'],
  ['caja_almacen', 'negocio'],
]))
  test(
    'ruta y carga diferida se bloquean para ' + rol + ' en ' + plan,
    { timeout: 120000 },
    async () => {
      const www = path.join(RAIZ_REPOSITORIO, 'apps/app/www'),
        archivos = [];
      for (const f of (await readdir(www)).filter((f) => f.endsWith('.js')))
        if ((await readFile(path.join(www, f), 'utf8')).includes('/panel/resumen'))
          archivos.push(f);
      assert.ok(
        archivos.length > 0,
        'El build debe contener la vista del panel para comprobar que no se descarga.',
      );
      const p = await abrirCatalogo(375, 812, 'light', rol, plan),
        descargas = /** @type {string[]} */ ([]);
      p.pagina.on('request', (r) => descargas.push(new URL(r.url()).pathname));
      try {
        await p.pagina.goto(p.base + '/inicio');
        await expect(
          p.pagina.locator('nu-inicio').getByRole('link', { name: 'Ver resumen', exact: true }),
        ).toHaveCount(0);
        await p.pagina.goto(p.base + '/panel');
        await expect(p.pagina).toHaveURL(/\/sin-acceso\?motivo=(permiso|capacidad)/);
        await expect(p.pagina.locator('nu-panel')).toHaveCount(0);
        assert.equal(
          archivos.some((f) => descargas.some((d) => d.endsWith('/' + f))),
          false,
        );
      } finally {
        await p.cerrar();
      }
    },
  );
test(
  'teclado recorre actualización, tabla y vínculos en ambos temas',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'negocio');
    try {
      await sembrarPanel(p, true);
      const panel = await abrirPanel(p);
      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        await p.pagina.emulateMedia({ colorScheme: tema });
        await panel.getByRole('link', { name: 'Volver a Inicio', exact: true }).focus();
        await p.pagina.keyboard.press('Tab');
        await expect(panel.getByRole('button', { name: 'Sincronizar', exact: true })).toBeFocused();
        await p.pagina.keyboard.press('Tab');
        await expect(panel.locator('summary')).toBeFocused();
        await p.pagina.keyboard.press('Enter');
        await expect(panel.getByRole('table')).toBeVisible();
        await p.pagina.keyboard.press('Enter');
        await expect(panel.locator('details[open]')).toHaveCount(0);
        for (const nombre of ['Ver cobros', 'Ver cotizaciones', 'Ver inventario', 'Ver tareas']) {
          await p.pagina.keyboard.press('Tab');
          await expect(panel.getByRole('link', { name: nombre, exact: true })).toBeFocused();
        }
        await revisarPago(p.pagina, 'nu-panel', 'T8.1q');
      }
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'un rechazo de acceso retira las cifras y la copia anterior aun al recargar',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await sembrarPanel(p);
      const panel = await abrirPanel(p);
      await expect(panel.locator('.importe')).toHaveText('$156.60');
      await expect(panel.locator('nu-calendario-tareas')).toBeVisible();
      await p.pagina.waitForLoadState('networkidle');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT empresa_id,id,'capacidad','panel',0 FROM suscripcion WHERE empresa_id=$1",
          [p.cuenta.id],
        ),
      );
      const respuesta = p.pagina.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/v1/panel/resumen',
      );
      await panel.getByRole('button', { name: 'Sincronizar', exact: true }).click();
      assert.equal((await respuesta).status(), 403);
      await expect(panel.locator('.importe')).toHaveCount(0);
      await expect(panel.locator('nu-calendario-tareas')).toHaveCount(0);
      await expect(panel.getByRole('alert')).toContainText(
        'Tu cuenta ya no permite consultar el resumen.',
      );
      await p.pagina.reload();
      await p.pagina.waitForLoadState('networkidle');
      await expect(p.pagina.locator('nu-panel .importe')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
