import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, revisarCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';

for (const [width, height] of /** @type {const} */ ([
  [375, 812],
  [768, 1024],
  [1280, 800],
]))
  for (const tema of ['light', 'dark']) {
    test(`CRM notas e historial ${width} ${tema}`, { timeout: 120000 }, async () => {
      const p = await abrirCatalogo(
        width,
        height,
        /** @type {'light'|'dark'} */ (tema),
        'dueno',
        'inicio',
      );
      try {
        const r = await enEmpresa(p.cuenta.id, async () => {
          const c = await cliente.query(
            "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Papelería del Centro',$2) RETURNING id",
            [p.cuenta.id, p.cuenta.membresia_id],
          );
          const id = c.rows[0].id;
          await cliente.query(
            "INSERT INTO actividad(empresa_id,cliente_id,autor_id,tipo,resumen,ocurrio_en) VALUES($1,$2,$3,'llamada','Solicitó seguimiento de su compra',now())",
            [p.cuenta.id, id, p.cuenta.membresia_id],
          );
          return id;
        });
        await p.pagina.goto(`${p.base}/clientes/${r}`);
        await expect(
          p.pagina.getByRole('heading', { name: 'Papelería del Centro', exact: true }),
        ).toBeVisible({ timeout: 30000 });
        await p.pagina.locator('ion-segment-button[value="notas"]').click();
        const panel = p.pagina.locator('nu-historial-cliente');
        await panel
          .getByLabel('Nueva nota', { exact: true })
          .fill('Preparar propuesta para el viernes.', { timeout: 5000 });
        await panel.getByRole('button', { name: 'Guardar nota', exact: true }).click();
        await expect(
          panel
            .locator('ion-list')
            .getByText('Preparar propuesta para el viernes.', { exact: true }),
        ).toBeVisible({ timeout: 30000 });
        const n = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT count(*) FROM nota WHERE empresa_id=$1 AND cliente_id=$2', [
            p.cuenta.id,
            r,
          ]),
        );
        assert.equal(n.rows[0].count, '1');
        await revisarCatalogo(p.pagina, 'nu-historial-cliente', 'T5.2a', `${width}-${tema}`);
        await panel.getByRole('button', { name: 'Línea de tiempo', exact: true }).click();
        await expect(
          panel.getByText('Solicitó seguimiento de su compra', { exact: true }),
        ).toBeVisible();
        await p.pagina.goto(`${p.base}/tareas`);
        const tareas = p.pagina.locator('nu-tareas');
        await tareas.getByRole('button', { name: 'Nueva tarea', exact: true }).click();
        await tareas.getByLabel('Título de la tarea', { exact: true }).fill('Confirmar entrega');
        await tareas.getByLabel('Vence (opcional)', { exact: true }).fill('2026-10-20T18:00');
        await tareas.getByLabel('Recordar (opcional)', { exact: true }).fill('2026-10-20T17:00');
        await tareas.getByRole('button', { name: 'Guardar tarea', exact: true }).click();
        await expect(
          tareas.getByText('Confirmar entrega', { exact: true }).filter({ visible: true }),
        ).toBeVisible({ timeout: 30000 });
        await revisarCatalogo(p.pagina, 'nu-tareas', 'T5.2b', `${width}-${tema}`);
        await tareas
          .getByRole('button', { name: 'Completar Confirmar entrega', exact: true })
          .filter({ visible: true })
          .click();
        await expect(
          tareas.getByText('Confirmar entrega', { exact: true }).filter({ visible: true }),
        ).toHaveCount(0);
        const hecha = await enEmpresa(p.cuenta.id, () =>
          cliente.query('SELECT estado,recordar_en,vence_en FROM tarea WHERE empresa_id=$1', [
            p.cuenta.id,
          ]),
        );
        assert.equal(hecha.rows.length, 1);
        assert.equal(hecha.rows[0].estado, 'hecha');
        assert.equal(hecha.rows[0].recordar_en.toISOString(), '2026-10-20T23:00:00.000Z');
        await p.pagina.goto(`${p.base}/oportunidades`);
        const oportunidades = p.pagina.locator('nu-oportunidades');
        await oportunidades.getByRole('button', { name: 'Nueva oportunidad', exact: true }).click();
        await oportunidades
          .getByLabel('Título de la oportunidad', { exact: true })
          .fill('Pedido de libretas');
        await oportunidades.locator('ion-select[name="cliente"]').click();
        await p.pagina.getByRole('radio', { name: 'Papelería del Centro', exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await oportunidades
          .getByLabel('Importe estimado (opcional)', { exact: true })
          .fill('1234.50');
        await oportunidades
          .getByRole('button', { name: 'Guardar oportunidad', exact: true })
          .click();
        await expect(
          oportunidades.getByText('Pedido de libretas', { exact: true }).filter({ visible: true }),
        ).toBeVisible({ timeout: 30000 });
        await oportunidades
          .getByRole('button', { name: 'Cambiar etapa de Pedido de libretas', exact: true })
          .filter({ visible: true })
          .click();
        const ganada = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT nombre,id FROM pipeline_etapa WHERE empresa_id=$1 AND tipo='ganada'",
            [p.cuenta.id],
          ),
        );
        await oportunidades.locator('ion-select[name="destino"]').click();
        await p.pagina.getByRole('radio', { name: ganada.rows[0].nombre, exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await oportunidades.getByRole('button', { name: 'Guardar etapa', exact: true }).click();
        await expect(
          oportunidades.getByRole('heading', { name: new RegExp(`^${ganada.rows[0].nombre}`) }),
        ).toBeVisible({ timeout: 30000 });
        await revisarCatalogo(p.pagina, 'nu-oportunidades', 'T5.2c', `${width}-${tema}`);
        const eventos = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT count(*) FROM actividad WHERE empresa_id=$1 AND cliente_id=$2 AND tipo='cambio_etapa'",
            [p.cuenta.id, r],
          ),
        );
        assert.equal(eventos.rows[0].count, '1');
      } catch (e) {
        await p.pagina.screenshot({ path: 'tmp/crm-ui-error.png' });
        throw e;
      } finally {
        await p.cerrar();
      }
    });
  }
