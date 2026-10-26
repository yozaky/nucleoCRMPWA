import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';
import { crearAviso } from './notificaciones-fixture.mjs';
test(
  'un rechazo de lectura retira la copia y no reaparece tras recargar',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      await crearAviso(p);
      const vista = await abrir(p);
      await p.pagina.waitForLoadState('networkidle');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query("UPDATE suscripcion SET estado='cancelada' WHERE empresa_id=$1", [
          p.cuenta.id,
        ]),
      );
      const respuesta = p.pagina.waitForResponse((r) =>
        /\/api\/v1\/notificaciones\/[^/]+\/leer$/.test(new URL(r.url()).pathname),
      );
      await vista
        .locator('.movil')
        .getByRole('button', { name: 'Marcar leída', exact: true })
        .click();
      assert.equal((await respuesta).status(), 403);
      await expect(vista.locator('nu-aviso-fila')).toHaveCount(0);
      await expect(vista.getByRole('alert')).toContainText('Tu acceso cambió');
      await p.pagina.reload();
      await p.pagina.waitForLoadState('networkidle');
      await expect(p.pagina.locator('nu-notificaciones nu-aviso-fila')).toHaveCount(0);
    } finally {
      await p.cerrar();
    }
  },
);
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p */
async function abrir(p) {
  await p.pagina.goto(p.base + '/notificaciones');
  const vista = p.pagina.locator('nu-notificaciones').filter({ visible: true });
  await expect(vista.getByRole('heading', { name: 'Notificaciones', exact: true })).toBeVisible();
  await expect(vista.getByRole('status').filter({ hasText: 'Página guardada' })).toBeVisible();
  await expect(
    vista.getByRole('button', { name: 'Actualizar bandeja', exact: true }),
  ).toBeEnabled();
  return vista;
}
test(
  'bandeja desde Más, contenido genérico, lectura con teclado y seis vistas accesibles',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'negocio');
    try {
      for (const tipo of /** @type {const} */ (['sistema', 'limite_plan', 'tarea', 'cobro']))
        await crearAviso(p, tipo);
      await p.pagina.goto(p.base + '/mas');
      await p.pagina.locator('nu-mas').getByText('Notificaciones', { exact: true }).click();
      const vista = p.pagina.locator('nu-notificaciones').filter({ visible: true });
      await expect(vista.getByRole('status')).toContainText('4 avisos');
      await expect(vista).not.toContainText('sintético');
      await expect(vista).not.toContainText('123.45');
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-notificaciones', 'T8.2h');
          await revisar(
            p.pagina,
            'nu-notificaciones',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T8.2h',
          );
        }
      const fila = vista.getByRole('row').filter({ hasText: 'Cobros por revisar' }),
        boton = fila.getByRole('button', { name: 'Marcar leída', exact: true });
      await boton.focus();
      await p.pagina.keyboard.press('Enter');
      await expect(fila.getByRole('cell', { name: 'Leída', exact: true })).toBeVisible();
      await vista.locator('ion-segment-button[value=no_leidas]').click();
      await expect(vista.getByRole('status')).toContainText('3 avisos');
      await expect(vista.getByRole('row').filter({ hasText: 'Cobros por revisar' })).toHaveCount(0);
      await enEmpresa(p.cuenta.id, async () =>
        assert.equal(
          (
            await cliente.query(
              'SELECT id FROM notificacion WHERE usuario_id=$1 AND leida_en IS NOT NULL',
              [p.cuenta.usuario_id],
            )
          ).rowCount,
          1,
        ),
      );
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'bandeja PWA y filtros guardados sobreviven recarga sin red y mantienen lectura oficial',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis', {
      serviceWorkers: 'allow',
    });
    try {
      await crearAviso(p);
      await crearAviso(p, 'cobro');
      let vista = await abrir(p);
      await expect(vista.locator('.movil nu-aviso-fila')).toHaveCount(2);
      await expect(
        vista
          .locator('.movil nu-aviso-fila')
          .filter({ hasText: 'Cobros por revisar' })
          .getByRole('link', { name: 'Revisar', exact: true }),
      ).toHaveCount(0);
      await vista
        .locator('.movil')
        .getByRole('button', { name: 'Marcar leída', exact: true })
        .first()
        .click();
      await expect(
        vista.locator('.movil').getByRole('button', { name: 'Marcar leída', exact: true }),
      ).toHaveCount(1);
      await vista.locator('ion-segment-button[value=no_leidas]').click();
      await expect(vista.getByRole('status')).toContainText('1 aviso');
      await vista.locator('ion-segment-button[value=todas]').click();
      await expect(vista.getByRole('status')).toContainText('2 avisos');
      await p.pagina.waitForLoadState('networkidle');
      await p.contexto.setOffline(true);
      await p.pagina.reload();
      vista = p.pagina.locator('nu-notificaciones').filter({ visible: true });
      await expect(vista.locator('.movil nu-aviso-fila')).toHaveCount(2, { timeout: 30000 });
      await expect(
        vista.getByRole('button', { name: 'Actualizar bandeja', exact: true }),
      ).toBeDisabled();
      await expect(vista.locator('.aviso')).toContainText('Sin conexión');
      await vista.locator('ion-segment-button[value=no_leidas]').click();
      await expect(vista.locator('.movil nu-aviso-fila')).toHaveCount(1);
      await expect(
        vista.locator('.movil').getByRole('button', { name: 'Marcar leída', exact: true }),
      ).toBeDisabled();
      await revisarPago(p.pagina, 'nu-notificaciones', 'T8.2h');
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'página larga virtualiza cincuenta avisos y pagina sin perder el contexto',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'caja_almacen', 'gratis');
    try {
      await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          "INSERT INTO notificacion(empresa_id,usuario_id,tipo,titulo,cuerpo) SELECT $1,$2,'sistema','Aviso','Texto genérico' FROM generate_series(1,53)",
          [p.cuenta.id, p.cuenta.usuario_id],
        ),
      );
      const vista = await abrir(p);
      await expect(vista.getByRole('status')).toContainText('50 avisos');
      assert.ok((await vista.locator('.movil nu-aviso-fila').count()) < 50);
      const virtual = vista.getByRole('region', { name: 'Lista de notificaciones', exact: true });
      await expect(virtual).toBeVisible();
      await virtual.evaluate((e) => {
        e.scrollTop = e.scrollHeight;
      });
      await vista.getByRole('button', { name: 'Anteriores', exact: true }).click();
      await expect(vista.getByRole('status')).toContainText('3 avisos');
      await vista.getByRole('button', { name: 'Más recientes', exact: true }).click();
      await expect(vista.getByRole('status')).toContainText('50 avisos');
    } finally {
      await p.cerrar();
    }
  },
);
