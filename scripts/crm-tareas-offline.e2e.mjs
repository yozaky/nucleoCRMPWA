import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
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
        await editorTarea.getByLabel('Vence (opcional)', { exact: true }).fill('2026-10-22T18:00');
        await editorTarea
          .getByLabel('Recordar (opcional)', { exact: true })
          .fill('2026-10-22T17:00');
        await editorTarea.getByRole('button', { name: 'Guardar tarea', exact: true }).click();
        const completar = panel
          .getByRole('button', { name: 'Completar Seguimiento sin red', exact: true })
          .filter({ visible: true });
        await expect(completar).toBeVisible();
        await expect(completar).toBeDisabled();
        await expect(
          panel.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        await revisarCatalogo(p.pagina, 'nu-tareas', 'T5.3h', `${width}-${tema}`);
        await p.contexto.setOffline(false);
        await esperarColaCrm(p.pagina);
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
