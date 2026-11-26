import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { esperarColaCrm } from './crm-sin-red-prueba.mjs';
for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of /** @type {const} */ (['light', 'dark']))
    test(`Tarea sin red ${width} ${tema}`, { timeout: 90000 }, async () => {
      const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio');
      try {
        await p.pagina.goto(`${p.base}/tareas`);
        const panel = p.pagina.locator('nu-tareas');
        await expect(panel.getByRole('button', { name: 'Nueva tarea', exact: true })).toBeVisible();
        await esperarColaCrm(p.pagina);
        await p.contexto.setOffline(true);
        await panel.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
        const editorTarea = p.pagina.getByRole('dialog', { name: 'Nueva tarea', exact: true });
        await editorTarea
          .getByLabel('Título de la tarea', { exact: true })
          .fill('Seguimiento sin red');
        await editorTarea.getByLabel('Vence', { exact: true }).fill('2026-10-22T18:00');
        const recordar = editorTarea.getByLabel('Recordar', { exact: true });
        await recordar.fill('2026-10-22T19:00');
        await recordar.blur();
        await expect(
          editorTarea.getByText('Elige una hora igual o anterior al vencimiento.'),
        ).toBeVisible();
        const ayuda = editorTarea.getByRole('button', { name: 'Ayuda sobre Recordar' });
        await ayuda.click();
        await expect(recordar).toHaveAccessibleDescription(/consultarlas/);
        await revisarPago(
          p.pagina,
          'nu-tareas',
          process.argv.includes('--capturas-estilo') ? 'T-UX.2c2/tareas' : 'T-UX.9i',
          `${width}-${tema}`,
        );
        await ayuda.press('Escape');
        await expect(ayuda).toBeFocused();
        await recordar.fill('2026-10-22T17:00');
        await editorTarea.getByRole('button', { name: 'Guardar tarea', exact: true }).click();
        const completar = panel
          .getByRole('button', { name: 'Completar Seguimiento sin red', exact: true })
          .filter({ visible: true });
        await expect(completar).toBeVisible();
        await expect(completar).toBeDisabled();
        await expect(
          panel.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        await p.contexto.setOffline(false);
        await p.pagina.goto(p.base + '/sincronizacion');
        await p.pagina
          .locator('nu-sync')
          .getByRole('button', { name: 'Sincronizar ahora', exact: true })
          .click();
        await esperarColaCrm(p.pagina);
        await p.pagina.goto(p.base + '/tareas');
        await expect(completar).toBeEnabled();
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT titulo,recordar_en FROM tarea WHERE empresa_id=$1', [p.cuenta.id]),
        );
        assert.equal(filas.rowCount, 1);
        assert.equal(filas.rows[0].titulo, 'Seguimiento sin red');
        assert.equal(filas.rows[0].recordar_en.toISOString(), '2026-10-22T23:00:00.000Z');
        await completar.click();
        await p.pagina.getByRole('button', { name: 'Completar tarea', exact: true }).click();
        await expect(completar).toHaveCount(0);
      } finally {
        await p.cerrar();
      }
    });
