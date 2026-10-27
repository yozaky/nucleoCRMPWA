import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect } from '@playwright/test';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { simularAndroid, emitirAndroid, estadoAndroid } from './android-puente-prueba.mjs';

test(
  'tocar un push Android abre solo la bandeja tras renovar acceso y nunca registra automáticamente',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await simularAndroid(p);
      await p.pagina.goto(p.base + '/inicio');
      await expect(p.pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await p.pagina.waitForLoadState('networkidle');
      await emitirAndroid(p.pagina, 'PushNotifications', 'pushNotificationActionPerformed', {
        notification: { data: { ruta: 'https://ejemplo.invalid' } },
      });
      assert.equal(new URL(p.pagina.url()).pathname, '/inicio');
      await emitirAndroid(p.pagina, 'PushNotifications', 'pushNotificationActionPerformed', {
        notification: { data: { ruta: '/notificaciones' } },
      });
      await expect(
        p.pagina
          .locator('nu-notificaciones')
          .getByRole('heading', { name: 'Notificaciones', exact: true }),
      ).toBeVisible();
      assert.equal(await estadoAndroid(p.pagina, 'permisos'), 0);
      assert.equal(await estadoAndroid(p.pagina, 'registros'), 0);
    } finally {
      await p.cerrar();
    }
  },
);

test(
  'un push recibido con sesión revocada retira datos y token nativo y pide acceso',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark');
    try {
      await simularAndroid(p);
      await p.pagina.goto(p.base + '/inicio');
      await expect(p.pagina.getByRole('heading', { name: 'Inicio', exact: true })).toBeVisible();
      await p.pagina.waitForLoadState('networkidle');
      await enEmpresa(p.cuenta.id, () =>
        cliente.query('UPDATE sesion SET revocada_en=clock_timestamp() WHERE usuario_id=$1', [
          p.cuenta.usuario_id,
        ]),
      );
      await emitirAndroid(p.pagina, 'PushNotifications', 'pushNotificationActionPerformed', {
        notification: { data: { ruta: '/notificaciones' } },
      });
      await expect(
        p.pagina.getByRole('heading', { name: 'Iniciar sesión', exact: true }),
      ).toBeVisible();
      assert.ok(Number(await estadoAndroid(p.pagina, 'retiros')) >= 1);
      assert.ok(Number(await estadoAndroid(p.pagina, 'limpiezas')) >= 2);
    } finally {
      await p.cerrar();
    }
  },
);
