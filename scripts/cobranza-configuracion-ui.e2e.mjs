import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
test(
  'configuración real: capturas, validación, guardado, recarga y suspensión',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina.getByRole('link', { name: 'Recordatorios de cobro', exact: true }).click();
      const panel = p.pagina.locator('nu-configuracion-cobranza');
      await expect(panel.getByLabel('Días del recordatorio', { exact: true })).toHaveValue(
        '-3, 0, 3, 7, 15',
      );
      await p.pagina.waitForLoadState('networkidle');
      const ayuda = panel.getByRole('button', { name: 'Ayuda sobre Días del recordatorio' });
      await ayuda.click();
      await expect(
        panel.getByLabel('Días del recordatorio', { exact: true }),
      ).toHaveAccessibleDescription(/número negativo/);
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(
            p.pagina,
            'nu-configuracion-cobranza',
            'T-UX.9l',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await ayuda.press('Escape');
      await expect(ayuda).toBeFocused();
      await panel.getByLabel('Días del recordatorio', { exact: true }).fill('0,0');
      await panel.getByRole('button', { name: 'Guardar configuración', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('Revisa los días');
      await panel.getByLabel('Días del recordatorio', { exact: true }).fill('7, -2, 0');
      await panel.getByLabel('Hora del aviso', { exact: true }).fill('10:15');
      await panel.getByRole('button', { name: 'Guardar configuración', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('Configuración guardada.');
      await p.pagina.reload();
      await expect(panel.getByLabel('Días del recordatorio', { exact: true })).toHaveValue(
        '-2, 0, 7',
      );
      await expect(panel.getByLabel('Hora del aviso', { exact: true })).toHaveValue('10:15');
      await panel.getByLabel('Días del recordatorio', { exact: true }).fill('');
      await panel.getByRole('button', { name: 'Guardar configuración', exact: true }).click();
      await expect(panel.getByRole('status')).toHaveText('Configuración guardada.');
      const filas = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT dias_recordatorio FROM config_cobranza WHERE empresa_id=$1', [
          p.cuenta.id,
        ]),
      );
      assert.deepEqual(filas.rows[0].dias_recordatorio, []);
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Guardar configuración', exact: true }),
      ).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'un cambio concurrente exige volver a consultar y no sobrescribe',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'inicio');
    try {
      await p.pagina.goto(p.base + '/ajustes/cobranza');
      const panel = p.pagina.locator('nu-configuracion-cobranza');
      await expect(panel.getByLabel('Días del recordatorio', { exact: true })).toBeVisible();
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'UPDATE config_cobranza SET dias_recordatorio=ARRAY[0,10],version=version+1 WHERE empresa_id=$1',
          [p.cuenta.id],
        ),
      );
      await panel.getByRole('button', { name: 'Guardar configuración', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('La configuración cambió');
      await panel.getByRole('button', { name: 'Volver a consultar', exact: true }).click();
      await expect(panel.getByLabel('Días del recordatorio', { exact: true })).toHaveValue('0, 10');
    } finally {
      await p.cerrar();
    }
  },
);
