import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { cuentaArco, seleccionarArco, confirmarArco } from './arco-ui-prueba.mjs';
import { crearArco } from './arco-fixture.mjs';
const selector = 'nu-arco-detalle',
  formulario = 'nu-arco-seguimiento';
/** @param {import('@playwright/test').Page} pagina @param {string} accion */
async function enviar(pagina, accion) {
  await pagina
    .locator(formulario)
    .getByRole('button', { name: 'Registrar seguimiento', exact: true })
    .click();
  await confirmarArco(pagina, accion);
  await expect(pagina.locator(formulario + ' ion-select')).toHaveJSProperty('value', '');
}
test(
  'gestión completa, identidad, plazo, ampliación y resolución; seis vistas y teclado',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await cuentaArco(p),
        f = await crearArco(c, c.cliente_id);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
      const panel = p.pagina.locator(selector),
        form = p.pagina.locator(formulario);
      await seleccionarArco(p.pagina, formulario, 'Acción de seguimiento', 'Iniciar atención');
      await enviar(p.pagina, 'Iniciar atención');
      await seleccionarArco(
        p.pagina,
        formulario,
        'Acción de seguimiento',
        'Registrar verificación de identidad',
      );
      await form
        .getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true })
        .fill('Verificación presencial declarada sin almacenar identificaciones');
      await form.getByRole('checkbox').click();
      await enviar(p.pagina, 'Registrar verificación de identidad');
      await expect(
        panel.getByRole('button', { name: 'Descargar JSON', exact: true }),
      ).toBeEnabled();
      await seleccionarArco(
        p.pagina,
        formulario,
        'Acción de seguimiento',
        'Revisar fecha de respuesta',
      );
      const fecha = new Date();
      fecha.setUTCDate(fecha.getUTCDate() + 30);
      await form
        .locator('ion-input[label="Fecha de respuesta revisada"] input')
        .fill(fecha.toISOString().slice(0, 10));
      await form
        .getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true })
        .fill('Calendario aplicable revisado');
      await enviar(p.pagina, 'Revisar fecha de respuesta');
      await seleccionarArco(p.pagina, formulario, 'Acción de seguimiento', 'Ampliar plazo');
      await form
        .getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true })
        .fill('Búsqueda adicional de documentos justificada');
      await enviar(p.pagina, 'Ampliar plazo');
      await seleccionarArco(p.pagina, formulario, 'Acción de seguimiento', 'Registrar atención');
      await form
        .getByRole('textbox', { name: 'Resolución y medio de respuesta', exact: true })
        .fill('Se entregó la respuesta y la copia revisada personalmente');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, selector, 'T8.4i2');
          if (process.argv.includes('--capturas')) {
            await form
              .getByRole('heading', { name: 'Registrar seguimiento', exact: true })
              .evaluate((el) => el.scrollIntoView({ block: 'start' }));
            await mkdir(new URL('../docs/capturas/T8.4i2/', import.meta.url), { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(
                new URL(
                  `../docs/capturas/T8.4i2/${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
                  import.meta.url,
                ),
              ),
              animations: 'disabled',
            });
          }
        }
      await form.getByRole('button', { name: 'Registrar seguimiento', exact: true }).focus();
      await form.getByRole('button', { name: 'Registrar seguimiento', exact: true }).press('Enter');
      await confirmarArco(p.pagina, 'Registrar atención');
      await expect(form).toContainText('Solicitud resuelta');
      await expect(
        form.getByRole('button', { name: 'Registrar seguimiento', exact: true }),
      ).toBeDisabled();
      await enEmpresa(p.cuenta.id, async () => {
        const s = await cliente.query(
          'SELECT estado,ampliada_en,identidad_verificada_en FROM solicitud_arco WHERE id=$1',
          [f.entrada.id],
        );
        assert.equal(s.rows[0].estado, 'atendida');
        assert.ok(s.rows[0].ampliada_en && s.rows[0].identidad_verificada_en);
        const v = await cliente.query(
          'SELECT bloqueado_en,acepta_contacto FROM cliente WHERE id=$1',
          [f.cliente_id],
        );
        assert.equal(v.rows[0].bloqueado_en, null);
        assert.equal(v.rows[0].acepta_contacto, true);
      });
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'conflicto conserva motivo, consultar permite corregir y salir pide descarte',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await cuentaArco(p),
        f = await crearArco(c, c.cliente_id);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
      const panel = p.pagina.locator(selector),
        form = p.pagina.locator(formulario);
      await seleccionarArco(p.pagina, formulario, 'Acción de seguimiento', 'Ampliar plazo');
      await form
        .getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true })
        .fill('Motivo que debe conservarse');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "UPDATE solicitud_arco SET contacto='Medio actualizado por otro dispositivo' WHERE id=$1",
          [f.entrada.id],
        ),
      );
      await form.getByRole('button', { name: 'Registrar seguimiento', exact: true }).click();
      await confirmarArco(p.pagina, 'Ampliar plazo');
      await expect(panel.getByRole('alert')).toContainText('Tu captura se conserva');
      await expect(
        form.getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true }),
      ).toHaveValue('Motivo que debe conservarse');
      await panel.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click();
      await expect(
        form.getByRole('button', { name: 'Registrar seguimiento', exact: true }),
      ).toBeEnabled();
      await expect(
        form.getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true }),
      ).toHaveValue('Motivo que debe conservarse');
      await panel.getByRole('link', { name: 'Volver a solicitudes', exact: true }).click();
      await confirmarArco(p.pagina, 'Volver');
      await expect(form).toBeVisible();
      await enviar(p.pagina, 'Ampliar plazo');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'una ampliación con respuesta perdida no se repite después de consultar',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await cuentaArco(p),
        f = await crearArco(c, c.cliente_id);
      await p.pagina.goto(p.base + '/ajustes/solicitudes-datos/' + f.entrada.id);
      const panel = p.pagina.locator(selector),
        form = p.pagina.locator(formulario);
      await seleccionarArco(p.pagina, formulario, 'Acción de seguimiento', 'Ampliar plazo');
      await form
        .getByRole('textbox', { name: 'Motivo o constancia de la gestión', exact: true })
        .fill('Gestión registrada sin duplicación');
      await p.contexto.route('**/api/v1/privacidad/solicitudes-arco/*', async (r) => {
        if (r.request().method() === 'PATCH') {
          const respuesta = await r.fetch();
          assert.equal(respuesta.status(), 200);
          await r.abort('failed');
        } else await r.continue();
      });
      await form.getByRole('button', { name: 'Registrar seguimiento', exact: true }).click();
      await confirmarArco(p.pagina, 'Ampliar plazo');
      await expect(panel.getByRole('alert')).toContainText('No se pudo confirmar');
      await p.contexto.unroute('**/api/v1/privacidad/solicitudes-arco/*');
      await panel.getByRole('button', { name: 'Actualizar solicitud', exact: true }).click();
      await expect(form).toContainText('Esta acción ya no está disponible');
      await expect(
        form.getByRole('button', { name: 'Registrar seguimiento', exact: true }),
      ).toBeDisabled();
      const r = await enEmpresa(p.cuenta.id, () =>
        cliente.query("SELECT id FROM evento_arco WHERE solicitud_id=$1 AND accion='ampliar'", [
          f.entrada.id,
        ]),
      );
      assert.equal(r.rowCount, 1);
    } finally {
      await p.cerrar();
    }
  },
);
