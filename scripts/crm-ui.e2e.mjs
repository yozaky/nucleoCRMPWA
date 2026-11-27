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
  for (const tema of ['light', 'dark']) {
    test(`CRM completo ${width} ${tema}`, { timeout: 120000 }, async () => {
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
            "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id,whatsapp,acepta_contacto) VALUES($1,'persona','Papelería del Centro',$2,'+525500000001',true) RETURNING id",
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
        await esperarColaCrm(p.pagina);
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
        const editorTarea = p.pagina.getByRole('dialog', { name: 'Nueva tarea', exact: true });
        await editorTarea
          .getByLabel('Título de la tarea', { exact: true })
          .fill('Confirmar entrega');
        await editorTarea.getByLabel('Vence', { exact: true }).fill('2026-10-20T18:00');
        await editorTarea.getByLabel('Recordar', { exact: true }).fill('2026-10-20T17:00');
        await editorTarea.getByRole('button', { name: 'Guardar tarea', exact: true }).click();
        await expect(
          tareas.getByText('Confirmar entrega', { exact: true }).filter({ visible: true }),
        ).toBeVisible({ timeout: 30000 });
        await revisarCatalogo(p.pagina, 'nu-tareas', 'T5.2b', `${width}-${tema}`);
        await esperarColaCrm(p.pagina);
        await tareas
          .getByRole('button', { name: 'Completar Confirmar entrega', exact: true })
          .filter({ visible: true })
          .click();
        const confirmacion = p.pagina.getByRole('alertdialog', { name: '¿Completar tarea?' });
        await expect(confirmacion).toContainText('Confirmar entrega');
        await confirmacion.getByRole('button', { name: 'Completar tarea', exact: true }).click();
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
        await oportunidades
          .getByRole('button', { name: 'Nueva posible venta', exact: true })
          .click();
        const alta = p.pagina.getByRole('dialog', { name: 'Nueva posible venta', exact: true });
        const cambiarEtapa = p.pagina.getByRole('dialog', { name: 'Cambiar etapa', exact: true });
        await alta
          .getByLabel('Nombre de la posible venta', { exact: true })
          .fill('Pedido de libretas');
        await alta.locator('ion-select[name="cliente"]').click();
        await p.pagina.getByRole('radio', { name: 'Papelería del Centro', exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await alta.getByLabel('Importe estimado (opcional)', { exact: true }).fill('1234.50');
        await alta.getByRole('button', { name: 'Guardar posible venta', exact: true }).click();
        await expect(
          oportunidades.getByText('Pedido de libretas', { exact: true }).filter({ visible: true }),
        ).toBeVisible({ timeout: 30000 });
        await esperarColaCrm(p.pagina);
        await expect(
          oportunidades.getByText('Pendiente de enviar', { exact: true }).filter({ visible: true }),
        ).toHaveCount(0);
        await oportunidades
          .getByRole('button', { name: 'Cambiar etapa de Pedido de libretas', exact: true })
          .filter({ visible: true })
          .click();
        const perdida = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT nombre FROM pipeline_etapa WHERE empresa_id=$1 AND tipo='perdida'",
            [p.cuenta.id],
          ),
        );
        await cambiarEtapa.locator('ion-select[name="destino"]').click();
        await p.pagina.getByRole('radio', { name: perdida.rows[0].nombre, exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await cambiarEtapa.getByRole('button', { name: 'Guardar etapa', exact: true }).click();
        await expect(cambiarEtapa.getByRole('alert')).toHaveText(
          'Escribe por qué se perdió esta posible venta.',
        );
        const ganada = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT nombre,id FROM pipeline_etapa WHERE empresa_id=$1 AND tipo='ganada'",
            [p.cuenta.id],
          ),
        );
        await cambiarEtapa.locator('ion-select[name="destino"]').click();
        await p.pagina.getByRole('radio', { name: ganada.rows[0].nombre, exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await cambiarEtapa.getByRole('button', { name: 'Guardar etapa', exact: true }).click();
        await expect(
          oportunidades.getByRole('heading', { name: new RegExp(`^${ganada.rows[0].nombre}`) }),
        ).toBeVisible({ timeout: 30000 });
        await revisarCatalogo(p.pagina, 'nu-oportunidades', 'T5.2c', `${width}-${tema}`);
        await esperarColaCrm(p.pagina);
        const eventos = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT count(*) FROM actividad WHERE empresa_id=$1 AND cliente_id=$2 AND tipo='cambio_etapa'",
            [p.cuenta.id, r],
          ),
        );
        assert.equal(eventos.rows[0].count, '1');
        await p.contexto.route('https://wa.me/**', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'text/plain',
            body: 'Chat de prueba interceptado.',
          }),
        );
        await p.pagina.goto(`${p.base}/clientes/${r}`);
        await p.pagina.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }).click();
        const modal = p.pagina.locator('ion-modal').filter({
          has: p.pagina.locator('section[aria-label="Mensaje de WhatsApp"]'),
        });
        await modal.locator('ion-select[name="plantilla"]').click();
        await p.pagina.getByRole('radio', { name: 'Seguimiento', exact: true }).click();
        await expect(p.pagina.locator('ion-popover')).toHaveCount(0);
        await modal.getByRole('button', { name: 'Preparar mensaje', exact: true }).click();
        const abrir = modal.getByRole('link', { name: 'Abrir WhatsApp', exact: true });
        await expect(abrir).toBeVisible();
        const enlace = await abrir.getAttribute('href');
        assert.ok(enlace && enlace.startsWith('https://wa.me/525500000001?'));
        assert.ok(new URL(enlace).searchParams.get('text')?.includes('Papelería del Centro'));
        await revisarCatalogo(
          p.pagina,
          'ion-modal:has(section[aria-label="Mensaje de WhatsApp"])',
          'T5.2d',
          `${width}-${tema}`,
        );
        const popup = p.contexto.waitForEvent('page');
        await abrir.click();
        const chat = await popup;
        await chat.close();
        await expect(modal.getByRole('status')).toHaveText('Confirma el envío en WhatsApp.');
        await modal.getByRole('button', { name: 'Cerrar WhatsApp', exact: true }).click();
        await expect(modal).not.toBeVisible();
        await p.pagina.locator('ion-segment-button[value="notas"]').click();
        const historial = p.pagina.locator('nu-historial-cliente');
        await historial.getByRole('button', { name: 'Línea de tiempo', exact: true }).click();
        await expect(
          historial.getByText('Se solicitó abrir WhatsApp con un mensaje.', { exact: true }),
        ).toBeVisible({ timeout: 30000 });
        await esperarColaCrm(p.pagina);
        const whatsapp = await enEmpresa(p.cuenta.id, () =>
          cliente.query(
            "SELECT count(*) FROM actividad WHERE empresa_id=$1 AND cliente_id=$2 AND tipo='whatsapp'",
            [p.cuenta.id, r],
          ),
        );
        assert.equal(whatsapp.rows[0].count, '1');
      } catch (e) {
        await p.pagina.screenshot({ path: 'tmp/crm-ui-error.png' });
        throw e;
      } finally {
        await p.cerrar();
      }
    });
  }

test(
  'Gratis conserva mensajes libres y bloquea CRM avanzado antes de cargar sus pantallas',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      for (const ruta of ['tareas', 'oportunidades']) {
        await p.pagina.goto(`${p.base}/${ruta}`);
        await expect(
          p.pagina.getByRole('heading', { name: 'Acceso no disponible', exact: true }),
        ).toBeVisible();
        await expect(
          p.pagina.getByText('Tu plan no tiene esta función. Consulta las opciones en Ajustes.', {
            exact: true,
          }),
        ).toBeVisible();
      }
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO cliente(empresa_id,tipo,nombre,responsable_id,whatsapp,acepta_contacto) VALUES($1,'persona','Cliente de Gratis',$2,'+525500000001',true) RETURNING id",
          [p.cuenta.id, p.cuenta.membresia_id],
        ),
      );
      const id = r.rows[0].id;
      await p.pagina.goto(`${p.base}/clientes/${id}`);
      await p.pagina.getByRole('button', { name: 'Enviar por WhatsApp', exact: true }).click();
      const modal = p.pagina.locator('ion-modal').filter({
        has: p.pagina.locator('section[aria-label="Mensaje de WhatsApp"]'),
      });
      await expect(
        modal.getByText(
          'Las plantillas están disponibles desde el plan Inicio. Puedes escribir tu mensaje.',
          { exact: true },
        ),
      ).toBeVisible();
      await expect(modal.locator('ion-select')).toHaveCount(0);
      await modal
        .getByLabel('Mensaje', { exact: true })
        .fill('Confirmar entrega <b>texto literal</b>.');
      await modal.getByRole('button', { name: 'Preparar mensaje', exact: true }).click();
      const enlace = modal.getByRole('link', { name: 'Abrir WhatsApp', exact: true });
      await expect(enlace).toBeVisible();
      assert.equal(
        new URL((await enlace.getAttribute('href')) ?? '').searchParams.get('text'),
        'Confirmar entrega <b>texto literal</b>.',
      );
    } finally {
      await p.cerrar();
    }
  },
);
