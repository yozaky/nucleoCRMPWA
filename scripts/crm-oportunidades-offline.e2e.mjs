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
    test(`Oportunidad sin red ${width} ${tema}`, { timeout: 90000 }, async () => {
      const p = await abrirCatalogo(width, height, tema, 'dueno', 'inicio');
      try {
        const ganada = await enEmpresa(p.cuenta.id, async () => {
          await cliente.query(
            "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id) VALUES($1,'persona','Cliente de oportunidad',$2)",
            [p.cuenta.id, p.cuenta.membresia_id],
          );
          return (
            await cliente.query(
              "SELECT nombre FROM pipeline_etapa WHERE empresa_id=$1 AND tipo='ganada'",
              [p.cuenta.id],
            )
          ).rows[0].nombre;
        });
        await p.pagina.goto(`${p.base}/sincronizacion`);
        const sincronizar = p.pagina.locator('#guardado-sincronizar');
        await sincronizar.click();
        await expect(sincronizar).toHaveText('Sincronizar ahora', { timeout: 15000 });
        await p.pagina.goto(`${p.base}/oportunidades`);
        const panel = p.pagina.locator('nu-oportunidades');
        await panel.getByRole('button', { name: 'Nueva posible venta', exact: true }).click();
        const editor = p.pagina.locator('ion-modal.modal-oportunidad').filter({ visible: true });
        await expect(
          editor.getByRole('heading', { name: 'Nueva posible venta', exact: true }),
        ).toBeVisible();
        await expect(
          editor.locator('ion-select-option').filter({ hasText: 'Cliente de oportunidad' }),
        ).toHaveCount(1);
        await p.contexto.setOffline(true);
        await editor
          .getByLabel('Nombre de la posible venta', { exact: true })
          .fill('Venta sin red');
        await editor.locator('ion-select[name="cliente"]').click({ timeout: 5000 });
        await p.pagina.getByRole('radio', { name: 'Cliente de oportunidad', exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await editor.getByLabel('Importe estimado (opcional)', { exact: true }).fill('1234.50');
        await editor.getByRole('button', { name: 'Guardar posible venta', exact: true }).click();
        await panel
          .getByRole('button', { name: 'Cambiar etapa de Venta sin red', exact: true })
          .filter({ visible: true })
          .click();
        await expect(
          editor.getByRole('heading', { name: 'Cambiar etapa', exact: true }),
        ).toBeVisible();
        await editor.locator('ion-select[name="destino"]').click({ timeout: 5000 });
        await p.pagina.getByRole('radio', { name: ganada, exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await editor.getByRole('button', { name: 'Guardar etapa', exact: true }).click();
        await expect(panel.getByRole('heading', { name: new RegExp(ganada) })).toBeVisible();
        await expect(
          panel.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
        ).toBeVisible();
        await revisarCatalogo(p.pagina, 'nu-oportunidades', 'T5.3i', `${width}-${tema}`);
        await p.contexto.setOffline(false);
        await esperarColaCrm(p.pagina);
        await expect(
          panel.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
        ).toHaveCount(0);
        const filas = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            'SELECT o.titulo,o.monto_estimado::text,e.tipo FROM oportunidad o JOIN pipeline_etapa e ON e.empresa_id=o.empresa_id AND e.id=o.etapa_id WHERE o.empresa_id=$1',
            [p.cuenta.id],
          ),
        );
        assert.deepEqual(filas.rows, [
          { titulo: 'Venta sin red', monto_estimado: '1234.50', tipo: 'ganada' },
        ]);
        const eventos = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT count(*) FROM actividad WHERE empresa_id=$1 AND tipo='cambio_etapa'",
            [p.cuenta.id],
          ),
        );
        assert.equal(eventos.rows[0].count, '1');
      } finally {
        await p.cerrar();
      }
    });
