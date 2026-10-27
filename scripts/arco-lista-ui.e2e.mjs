import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { cuentaArco, seleccionarArco, confirmarArco } from './arco-ui-prueba.mjs';
const selector = 'nu-arco-lista',
  ruta = '/ajustes/solicitudes-datos';

test(
  'consulta vencida conserva bandeja sin escritura; vendedor no abre la vista',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      await cuentaArco(p);
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [p.cuenta.id]),
      );
      await p.pagina.goto(p.base + ruta);
      const panel = p.pagina.locator(selector);
      await expect(
        panel.getByRole('heading', { name: 'Bandeja de solicitudes', exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByRole('button', { name: 'Registrar solicitud', exact: true }),
      ).toBeDisabled();
      await expect(
        panel.getByRole('textbox', { name: 'Nombre de quien solicita', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
    const v = await abrirCatalogo(1280, 800, 'light', 'vendedor', 'inicio');
    try {
      await v.pagina.goto(v.base + ruta);
      await expect(v.pagina.locator(selector)).toHaveCount(0);
    } finally {
      await v.cerrar();
    }
  },
);
/** @param {import('@playwright/test').Page} pagina */
async function llenar(pagina) {
  const panel = pagina.locator(selector);
  await panel.getByRole('button', { name: 'Cargar clientes', exact: true }).click();
  await seleccionarArco(pagina, selector, 'Cliente', 'Titular sintético ARCO');
  await panel
    .getByRole('textbox', { name: 'Nombre de quien solicita', exact: true })
    .fill('Solicitante sintético');
  await panel
    .getByRole('textbox', { name: 'Medio para responder', exact: true })
    .fill('Entrega presencial');
  await panel
    .getByRole('textbox', { name: 'Qué solicita la persona', exact: true })
    .fill('Acceso a mis datos del negocio');
  return panel;
}
test(
  'bandeja, alta de cliente y usuario, filtros y seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await cuentaArco(p);
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina.getByRole('link', { name: 'Solicitudes de datos', exact: true }).click();
      let panel = p.pagina.locator(selector);
      await panel.getByRole('button', { name: 'Registrar solicitud', exact: true }).click();
      await expect(panel.getByRole('alert')).toContainText('completa');
      panel = await llenar(p.pagina);
      await panel.getByRole('button', { name: 'Registrar solicitud', exact: true }).focus();
      await panel.getByRole('button', { name: 'Registrar solicitud', exact: true }).press('Enter');
      await confirmarArco(p.pagina, 'Registrar solicitud');
      await expect(panel.locator('.resultado')).toContainText('Solicitud registrada');
      await expect(panel.locator('.historial-movil')).toContainText('Titular sintético ARCO');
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
            selector,
            'T8.4g1',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await seleccionarArco(p.pagina, selector, 'Estado', 'Atendida');
      await expect(panel).toContainText('No hay solicitudes con este filtro');
      await seleccionarArco(
        p.pagina,
        selector,
        'Titular de los datos',
        'Mi usuario en esta empresa',
      );
      await panel
        .getByRole('textbox', { name: 'Nombre de quien solicita', exact: true })
        .fill('Usuario sintético');
      await panel
        .getByRole('textbox', { name: 'Medio para responder', exact: true })
        .fill('Correo de la cuenta');
      await panel
        .getByRole('textbox', { name: 'Qué solicita la persona', exact: true })
        .fill('Revisar mis datos de usuario en esta empresa');
      await panel.getByRole('button', { name: 'Registrar solicitud', exact: true }).click();
      await confirmarArco(p.pagina, 'Registrar solicitud');
      await expect(panel.locator('.resultado')).toContainText('Solicitud registrada');
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query('SELECT cliente_id,usuario_id FROM solicitud_arco'),
      );
      assert.equal(r.rowCount, 2);
      assert.equal(r.rows.filter((f) => f.usuario_id).length, 1);
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'respuesta perdida conserva el intento y reintentar no duplica; sin red conserva captura',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      await cuentaArco(p);
      await p.pagina.goto(p.base + ruta);
      const panel = await llenar(p.pagina);
      await p.contexto.setOffline(true);
      await expect(
        panel.getByRole('button', { name: 'Registrar solicitud', exact: true }),
      ).toBeDisabled();
      await expect(
        panel.getByRole('textbox', { name: 'Nombre de quien solicita', exact: true }),
      ).toHaveValue('Solicitante sintético');
      await p.contexto.setOffline(false);
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await p.contexto.route('**/api/v1/privacidad/solicitudes-arco', async (r) => {
        if (r.request().method() === 'POST') {
          const s = await r.fetch();
          assert.equal(s.status(), 201);
          await r.abort('failed');
        } else await r.continue();
      });
      await panel.getByRole('button', { name: 'Registrar solicitud', exact: true }).click();
      await confirmarArco(p.pagina, 'Registrar solicitud');
      await expect(panel.getByRole('alert')).toContainText('No se pudo confirmar');
      await p.contexto.unroute('**/api/v1/privacidad/solicitudes-arco');
      await panel.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
      await panel.getByRole('button', { name: 'Registrar solicitud', exact: true }).click();
      await confirmarArco(p.pagina, 'Registrar solicitud');
      await expect(panel.locator('.resultado')).toContainText('Solicitud registrada');
      assert.equal(
        (await enEmpresa(p.cuenta.id, () => cliente.query('SELECT id FROM solicitud_arco')))
          .rowCount,
        1,
      );
    } finally {
      await p.cerrar();
    }
  },
);
