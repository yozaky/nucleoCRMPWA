import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { expect } from '@playwright/test';
import { app, ConfigService } from './auth-fixture.mjs';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { simularAndroid, estadoAndroid } from './android-puente-prueba.mjs';
const claves = ['FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL', 'FCM_PRIVATE_KEY'];
const originales = new Map(claves.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const [k, v] of originales) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
function configurarFcm() {
  const c = app.get(ConfigService);
  c.set('FCM_PROJECT_ID', 'negocio-sintetico');
  c.set('FCM_CLIENT_EMAIL', 'prueba@ejemplo.invalid');
  c.set('FCM_PRIVATE_KEY', 'clave-fcm-sintetica-sin-valor-real');
}

test(
  'Android simulado activa explícitamente FCM, conserva sesión y estado al recargar y permite retiro por teclado',
  { timeout: 180000 },
  async () => {
    configurarFcm();
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await simularAndroid(p);
      await p.pagina.goto(p.base + '/ajustes/avisos');
      const vista = p.pagina.locator('nu-push-ajustes');
      await expect(vista.getByRole('button', { name: 'Activar avisos', exact: true })).toBeEnabled({
        timeout: 20000,
      });
      assert.equal(await estadoAndroid(p.pagina, 'permisos'), 0);
      assert.equal(await estadoAndroid(p.pagina, 'registros'), 0);
      await vista.getByRole('button', { name: 'Activar avisos', exact: true }).click();
      await expect(vista.locator('.estado')).toHaveText('Activos en este dispositivo');
      assert.equal(await estadoAndroid(p.pagina, 'permisos'), 1);
      assert.equal(await estadoAndroid(p.pagina, 'registros'), 1);
      const subs = await enEmpresa(p.cuenta.id, () =>
        cliente.query(
          'SELECT p.tipo,d.plataforma FROM push_suscripcion p JOIN dispositivo d ON d.id=p.dispositivo_id WHERE d.usuario_id=$1 AND p.activa',
          [p.cuenta.usuario_id],
        ),
      );
      assert.deepEqual(subs.rows, [{ tipo: 'fcm', plataforma: 'android' }]);
      await p.pagina.reload();
      await expect(vista.locator('.estado')).toHaveText('Activos en este dispositivo', {
        timeout: 20000,
      });
      assert.equal(await estadoAndroid(p.pagina, 'permisos'), 0);
      for (const tema of /** @type {const} */ (['light', 'dark'])) {
        await p.pagina.emulateMedia({ colorScheme: tema });
        for (const [width, height] of [
          [375, 812],
          [768, 1024],
          [1280, 800],
        ]) {
          assert.ok(width && height);
          await p.pagina.setViewportSize({ width, height });
          await revisarPago(p.pagina, 'nu-push-ajustes', 'T8.3m', `${tema}-${width}x${height}`);
        }
      }
      await vista.getByRole('button', { name: 'Desactivar avisos', exact: true }).focus();
      await p.pagina.keyboard.press('Enter');
      await expect(vista.locator('.estado')).toHaveText('Desactivados en este dispositivo');
      assert.equal(await estadoAndroid(p.pagina, 'retiros'), 1);
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'Android con permiso bloqueado o sin configuración conserva la bandeja sin registrar',
  { timeout: 180000 },
  async () => {
    for (const fcm of [true, false]) {
      configurarFcm();
      const p = await abrirCatalogo(375, 812, 'light');
      try {
        await simularAndroid(p, { fcm, permiso: 'denied' });
        await p.pagina.goto(p.base + '/ajustes/avisos');
        const vista = p.pagina.locator('nu-push-ajustes');
        await expect(
          vista.getByRole('button', { name: 'Activar avisos', exact: true }),
        ).toBeDisabled();
        await expect(
          vista.getByRole('link', { name: 'Abrir bandeja de notificaciones' }),
        ).toBeVisible();
        await expect(
          vista.getByText(
            fcm
              ? 'El dispositivo bloqueó los avisos. Cambia sus permisos para activarlos.'
              : 'Este dispositivo no admite estos avisos. Puedes consultar tu bandeja.',
            { exact: true },
          ),
        ).toBeVisible({ timeout: 20000 });
        assert.equal(await estadoAndroid(p.pagina, 'permisos'), 0);
        assert.equal(await estadoAndroid(p.pagina, 'registros'), 0);
      } finally {
        await p.cerrar();
      }
    }
  },
);
