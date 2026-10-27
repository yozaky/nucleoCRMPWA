import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { crearId } from '../packages/shared/dist/index.js';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { cuentaArco, seleccionarArco, confirmarArco } from './arco-ui-prueba.mjs';
import { pedir } from './crm-fixture.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
const lista = 'nu-incidentes',
  detalle = 'nu-incidente-detalle';
/** @param {import('@playwright/test').Page} pagina */
async function capturar(pagina) {
  const panel = pagina.locator(lista);
  await panel.getByRole('button', { name: 'Nuevo incidente', exact: true }).click();
  await panel.locator('ion-input input').fill('2026-10-25T12:00');
  await seleccionarArco(pagina, lista, 'Severidad inicial', 'Media');
  await panel
    .getByRole('textbox', { name: 'Descripción sin datos personales', exact: true })
    .fill('Incidente sintético para revisar el acceso técnico');
}
test(
  'alta desde Ajustes, gestión y cierre; seis vistas accesibles y teclado',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina.getByText('Incidentes de seguridad', { exact: true }).click();
      await capturar(p.pagina);
      await revisarPago(p.pagina, lista, 'T8.4m3');
      await p.pagina
        .locator(lista)
        .getByRole('button', { name: 'Registrar incidente', exact: true })
        .click();
      await confirmarArco(p.pagina, 'Registrar incidente');
      const panel = p.pagina.locator(detalle);
      await expect(
        panel.getByRole('heading', { name: 'Incidente de seguridad', exact: true }),
      ).toBeVisible();
      await seleccionarArco(p.pagina, detalle, 'Estado después de la gestión', 'Contenido');
      await panel
        .getByRole('textbox', { name: 'Acciones y evaluación realizadas', exact: true })
        .fill('Accesos restringidos y evidencias sintéticas revisadas');
      await panel.locator('ion-input input').fill('2026-10-26T12:00');
      await expect(
        panel.getByRole('button', { name: 'Guardar seguimiento', exact: true }),
      ).toBeDisabled();
      await panel.getByRole('checkbox').click();
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, detalle, 'T8.4m3');
          if (process.argv.includes('--capturas')) {
            await panel
              .getByRole('heading', { name: 'Registrar seguimiento', exact: true })
              .evaluate((el) => el.scrollIntoView({ block: 'start' }));
            await mkdir(new URL('../docs/capturas/T8.4m3/', import.meta.url), { recursive: true });
            await p.pagina.screenshot({
              path: fileURLToPath(
                new URL(
                  `../docs/capturas/T8.4m3/${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}.png`,
                  import.meta.url,
                ),
              ),
              animations: 'disabled',
            });
          }
        }
      const boton = panel.getByRole('button', { name: 'Guardar seguimiento', exact: true });
      await boton.focus();
      await p.pagina.keyboard.press('Enter');
      await confirmarArco(p.pagina, 'Guardar seguimiento');
      await expect(panel.locator('.estado')).toContainText('Contenido');
      await seleccionarArco(p.pagina, detalle, 'Estado después de la gestión', 'Cerrado');
      await panel
        .getByRole('textbox', { name: 'Acciones y evaluación realizadas', exact: true })
        .fill('Evaluación sintética terminada y medidas verificadas');
      await boton.click();
      await confirmarArco(p.pagina, 'Cerrar incidente');
      await expect(panel.locator('.estado')).toContainText('Cerrado');
      await expect(boton).toBeDisabled();
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'respuesta perdida reintenta la misma alta y conflicto conserva seguimiento',
  { timeout: 120000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      const c = await cuentaArco(p);
      await p.pagina.goto(p.base + '/ajustes/incidentes');
      await capturar(p.pagina);
      await p.pagina.route('**/api/v1/privacidad/incidentes', async (ruta) => {
        if (ruta.request().method() === 'POST') {
          await ruta.fetch();
          await ruta.abort('failed');
        } else await ruta.continue();
      });
      const panel = p.pagina.locator(lista);
      await panel.getByRole('button', { name: 'Registrar incidente', exact: true }).click();
      await confirmarArco(p.pagina, 'Registrar incidente');
      await expect(panel.getByRole('alert')).toBeVisible();
      await p.pagina.unroute('**/api/v1/privacidad/incidentes');
      await panel.getByRole('button', { name: 'Actualizar registros', exact: true }).click();
      await expect(
        panel.getByRole('button', { name: 'Reintentar registro', exact: true }),
      ).toBeEnabled();
      await panel.getByRole('button', { name: 'Reintentar registro', exact: true }).click();
      await confirmarArco(p.pagina, 'Registrar incidente');
      const ficha = p.pagina.locator(detalle);
      await expect(
        ficha.getByRole('heading', { name: 'Incidente de seguridad', exact: true }),
      ).toBeVisible();
      await expect(ficha.locator('.descripcion')).toHaveText(
        'Incidente sintético para revisar el acceso técnico',
      );
      const id = p.pagina.url().split('/').at(-1);
      await enEmpresa(c.cuenta.id, async () => {
        assert.equal((await cliente.query('SELECT id FROM incidente_seguridad')).rowCount, 1);
        await cliente.query('UPDATE incidente_seguridad SET acciones=acciones WHERE id=$1', [id]);
      });
      const acciones = ficha.getByRole('textbox', {
        name: 'Acciones y evaluación realizadas',
        exact: true,
      });
      await acciones.fill('Captura sintética conservada ante conflicto');
      await ficha.getByRole('button', { name: 'Guardar seguimiento', exact: true }).click();
      await confirmarArco(p.pagina, 'Guardar seguimiento');
      await expect(ficha.getByRole('alert')).toBeVisible();
      await expect(acciones).toHaveValue('Captura sintética conservada ante conflicto');
      await ficha.getByRole('link', { name: 'Volver a incidentes', exact: true }).click();
      await p.pagina
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Volver', exact: true })
        .click();
      await expect(acciones).toHaveValue('Captura sintética conservada ante conflicto');
      await p.contexto.setOffline(true);
      await expect(
        ficha.getByRole('button', { name: 'Guardar seguimiento', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'suscripción vencida consulta sin registrar y contador no accede',
  { timeout: 90000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      const c = await cuentaArco(p),
        id = crearId();
      assert.equal(
        (
          await pedir('POST', 'privacidad/incidentes', c.token, {
            id,
            descripcion: 'Incidente sintético consultable',
            severidad: 'baja',
            detectado_en: '2026-10-25T12:00:00Z',
          })
        ).status,
        201,
      );
      await enEmpresa(c.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [c.cuenta.id]),
      );
      await p.pagina.goto(p.base + '/ajustes/incidentes/' + id);
      const panel = p.pagina.locator(detalle);
      await expect(
        panel.getByText('Incidente sintético consultable', { exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByRole('button', { name: 'Guardar seguimiento', exact: true }),
      ).toBeDisabled();
    } finally {
      await p.cerrar();
    }
    const contador = await abrirCatalogo(375, 812, 'light', 'contador', 'negocio');
    try {
      await contador.pagina.goto(contador.base + '/ajustes/incidentes');
      await expect(contador.pagina).not.toHaveURL(/\/ajustes\/incidentes$/);
      await expect(contador.pagina.locator(lista)).toHaveCount(0);
    } finally {
      await contador.cerrar();
    }
  },
);
