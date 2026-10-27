import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { cuentaArco } from './arco-ui-prueba.mjs';
import { crearArco, rutaArco } from './arco-fixture.mjs';
import { pedir } from './crm-fixture.mjs';
const selector = 'nu-arco-detalle';
test(
  'abrir desde bandeja, detalle e historial en seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const cuenta = await cuentaArco(p),
        f = await crearArco(cuenta, cuenta.cliente_id);
      assert.equal(
        (
          await pedir('PATCH', rutaArco + '/' + f.entrada.id, cuenta.token, {
            version: 1,
            accion: 'iniciar',
          })
        ).status,
        200,
      );
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos');
      await p.pagina
        .locator('nu-arco-lista .historial-movil')
        .getByText('Titular sintético ARCO', { exact: true })
        .click();
      const panel = p.pagina.locator(selector);
      await expect(panel.locator('.nombre')).toHaveText('Titular sintético ARCO');
      await expect(panel).toContainText('Atención iniciada');
      await expect(panel).toContainText('Entrega en el negocio');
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
            'T8.4g2',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
          );
        }
      await panel.getByRole('link', { name: 'Privacidad del cliente', exact: true }).click();
      await expect(p.pagina.locator('nu-privacidad-cliente .nombre')).toHaveText(
        'Titular sintético ARCO',
      );
      await p.pagina
        .locator('nu-privacidad-cliente')
        .getByRole('link', { name: 'Ver solicitudes del negocio', exact: true })
        .click();
      await expect(p.pagina.locator('nu-arco-lista h1')).toHaveText('Solicitudes de datos');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'un rechazo de acceso retira contenido y una solicitud inexistente no deja datos anteriores',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const cuenta = await cuentaArco(p),
        f = await crearArco(cuenta, cuenta.cliente_id);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
      const panel = p.pagina.locator(selector);
      await expect(panel.locator('.nombre')).toHaveText('Titular sintético ARCO');
      await p.contexto.route('**/api/v1/privacidad/solicitudes-arco/*', (r) =>
        r.fulfill({
          status: 403,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            status: 403,
            code: 'SIN_PERMISO',
            title: 'Acceso no permitido',
            detail: 'Permiso retirado.',
          }),
        }),
      );
      await panel.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click();
      await expect(panel.getByRole('alert')).toHaveText('Permiso retirado.');
      await expect(panel.locator('.nombre')).toHaveCount(0);
      await p.contexto.unroute('**/api/v1/privacidad/solicitudes-arco/*');
      await p.pagina.goto(
        p.base + '/ajustes/solicitudes-datos/019c0e63-0000-7000-8000-000000000001',
      );
      await expect(panel.getByRole('alert')).toContainText('No se encontró la solicitud');
      await expect(panel).not.toContainText('Titular sintético ARCO');
    } finally {
      await p.cerrar();
    }
  },
);
