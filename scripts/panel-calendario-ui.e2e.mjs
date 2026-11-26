import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { abrirCatalogo, cliente, enEmpresa } from './ui-catalogo-prueba.mjs';
import { abrirPanel, sembrarPanel } from './ui-panel-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';

test(
  'agenda del resumen completa, adaptable y disponible sin conexión',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light', 'dueno', 'negocio', {
      serviceWorkers: 'allow',
    });
    try {
      const { hoy } = await sembrarPanel(p);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          `INSERT INTO tarea(empresa_id,asignada_a,titulo,vence_en,prioridad)
        SELECT $1,$2,'Seguimiento sintético ' || n,
          CASE WHEN n = 54 THEN NULL WHEN n = 53 THEN (($3::date + time '18:00') AT TIME ZONE zona_horaria)
            ELSE (($3::date - 1 + time '10:00') AT TIME ZONE zona_horaria) END,
          'alta'
        FROM empresa CROSS JOIN generate_series(1,54) n WHERE id=$1`,
          [p.cuenta.id, p.cuenta.membresia_id, hoy],
        ),
      );
      await p.pagina.goto(p.base + '/sincronizacion');
      await p.pagina
        .locator('nu-sync')
        .getByRole('button', { name: 'Sincronizar ahora', exact: true })
        .click();
      const panel = await abrirPanel(p);
      const agenda = panel.getByRole('region', { name: 'Calendario de tareas' });
      const delDia = agenda.getByRole('list', { name: 'Tareas del día' });
      await expect(delDia.getByText('Seguimiento sintético 53', { exact: true })).toBeVisible();
      await expect(delDia.getByText('Prioridad Alta', { exact: true })).toBeVisible();
      const sinFecha = agenda.getByText('Tareas sin fecha (1)', { exact: true });
      await sinFecha.click();
      await expect(agenda.getByText('Seguimiento sintético 54', { exact: true })).toBeVisible();
      await sinFecha.click();
      const grupo = agenda.getByRole('group', { name: /Días del mes/ });
      const seleccionada = grupo.locator('button[aria-pressed="true"]');
      await expect(seleccionada).toHaveAccessibleName(/hoy, 1 tarea$/);
      await seleccionada.focus();
      await p.pagina.keyboard.press('ArrowLeft');
      await expect(seleccionada).toBeFocused();
      await expect(seleccionada).toHaveAccessibleName(/52 tareas$/);
      const ayer = await seleccionada.getAttribute('data-dia');
      await expect(delDia.getByRole('listitem')).toHaveCount(52);
      await p.pagina.keyboard.press('ArrowRight');
      await expect(seleccionada).toBeFocused();
      await expect(seleccionada).toHaveAccessibleName(/hoy, 1 tarea$/);
      await agenda.getByRole('button', { name: 'Mes siguiente', exact: true }).click();
      await expect(agenda.getByText('No hay tareas pendientes para este día.')).toBeVisible();
      await agenda.getByRole('button', { name: 'Mes anterior', exact: true }).click();
      await agenda.getByRole('button', { name: 'Hoy', exact: true }).click();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          const fecha = agenda.getByLabel('Fecha de la agenda');
          if (width === 375) {
            await expect(fecha).toBeVisible();
            await expect(fecha).toHaveValue(hoy);
            await fecha.fill(ayer ?? '');
            await expect(delDia.getByRole('listitem')).toHaveCount(52);
            await agenda.getByRole('button', { name: 'Hoy', exact: true }).click();
          } else {
            await expect(fecha).toBeHidden();
            await expect(seleccionada).toBeVisible();
          }
          await revisarPago(p.pagina, 'nu-panel', 'TC2');
          if (process.argv.includes('--capturas')) {
            if (width < 1200) await agenda.evaluate((el) => el.scrollIntoView({ block: 'end' }));
            const destino = path.join(
              RAIZ_REPOSITORIO,
              'docs/capturas',
              process.argv.includes('--capturas-estilo') ? 'T-UX.2c3/agenda' : 'TC2',
            );
            await mkdir(destino, { recursive: true });
            await p.pagina.screenshot({
              path: path.join(destino, `${width}-${tema}.png`),
              animations: 'disabled',
            });
          }
        }
      await agenda.getByRole('link', { name: 'Abrir tareas' }).click();
      await expect(
        p.pagina.locator('nu-tareas').getByRole('heading', { name: 'Tareas' }),
      ).toBeVisible();
      await p.pagina.goBack();
      await expect(delDia.getByText('Seguimiento sintético 53', { exact: true })).toBeVisible();
      await p.contexto.setOffline(true);
      await agenda.getByRole('link', { name: 'Abrir tareas' }).click();
      const tareas = p.pagina.locator('nu-tareas');
      await tareas.getByRole('button', { name: 'Nueva tarea' }).click();
      await tareas.getByLabel('Título de la tarea').fill('Tarea nueva sin conexión');
      await tareas.getByLabel('Vence', { exact: true }).fill(hoy + 'T20:30');
      await tareas.getByRole('button', { name: 'Guardar tarea' }).click();
      await expect(tareas.getByRole('status')).toContainText('Tarea guardada');
      await p.pagina.goBack();
      await expect(delDia.getByText('Tarea nueva sin conexión', { exact: true })).toBeVisible();
      await expect(delDia.getByText('Pendiente de enviar', { exact: true })).toBeVisible();
      await p.pagina.reload();
      await expect(delDia.getByText('Seguimiento sintético 53', { exact: true })).toBeVisible();
      await expect(delDia.getByText('Tarea nueva sin conexión', { exact: true })).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
