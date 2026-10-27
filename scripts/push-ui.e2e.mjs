import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createECDH } from 'node:crypto';
import { expect } from '@playwright/test';
import { crearId } from '../packages/shared/dist/index.js';
import { app, ConfigService } from './auth-fixture.mjs';
import { abrirCatalogo, enEmpresa, cliente } from './ui-catalogo-prueba.mjs';
import { revisarPago } from './ui-pagos-prueba.mjs';
import { revisar } from './ui-cotizaciones-prueba.mjs';
const originales = new Map(
  ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'].map((k) => [k, process.env[k]]),
);
afterEach(() => {
  for (const [k, v] of originales) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
test(
  'un service worker bloqueado permite reintentar sin pedir permiso',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light');
    try {
      await simular(p);
      await p.pagina.goto(p.base + '/ajustes/avisos');
      const vista = p.pagina.locator('nu-push-ajustes');
      await expect(vista.getByRole('alert')).toContainText('No se pudo comprobar el estado', {
        timeout: 20000,
      });
      await expect(
        vista.getByRole('button', { name: 'Comprobar estado', exact: true }),
      ).toBeEnabled();
      await expect(
        vista.getByRole('button', { name: 'Activar avisos', exact: true }),
      ).toBeDisabled();
      assert.equal(
        await p.pagina.evaluate(() =>
          Number(localStorage.getItem('nu-prueba-push-solicitudes') ?? '0'),
        ),
        0,
      );
    } finally {
      await p.cerrar();
    }
  },
);
/** @param {Awaited<ReturnType<typeof abrirCatalogo>>} p @param {NotificationPermission} permiso */
async function simular(p, permiso = 'granted') {
  const clave = createECDH('prime256v1');
  clave.generateKeys();
  const c = app.get(ConfigService);
  c.set('VAPID_PUBLIC_KEY', clave.getPublicKey('base64url'));
  c.set('VAPID_PRIVATE_KEY', clave.getPrivateKey('base64url'));
  c.set('VAPID_SUBJECT', 'mailto:prueba@ejemplo.invalid');
  await p.contexto.addInitScript(
    ({ permiso, id }) => {
      Object.defineProperty(globalThis.Notification, 'permission', {
        configurable: true,
        get: () => permiso,
      });
      const crear = () => ({
        endpoint: 'https://fcm.googleapis.com/sintetico-' + id,
        expirationTime: null,
        options: { userVisibleOnly: true, applicationServerKey: new Uint8Array(65).buffer },
        getKey: (/** @type {string} */ nombre) =>
          new Uint8Array(nombre === 'auth' ? 16 : 65).buffer,
        toJSON: () => ({
          endpoint: 'https://fcm.googleapis.com/sintetico-' + id,
          expirationTime: null,
          keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) },
        }),
        unsubscribe: async () => {
          localStorage.setItem('nu-prueba-push-activa', '0');
          return true;
        },
      });
      Object.defineProperty(globalThis.PushManager.prototype, 'getSubscription', {
        configurable: true,
        value: async () => (localStorage.getItem('nu-prueba-push-activa') === '1' ? crear() : null),
      });
      Object.defineProperty(globalThis.PushManager.prototype, 'subscribe', {
        configurable: true,
        value: async () => {
          localStorage.setItem(
            'nu-prueba-push-solicitudes',
            String(Number(localStorage.getItem('nu-prueba-push-solicitudes') ?? '0') + 1),
          );
          localStorage.setItem('nu-prueba-push-activa', '1');
          return crear();
        },
      });
    },
    { permiso, id: crearId() },
  );
}
test(
  'Ajustes no solicita permiso sin un toque y conserva alta, recarga y retiro de push simulado',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'light', 'dueno', 'gratis', {
      serviceWorkers: 'allow',
    });
    try {
      await simular(p);
      await p.pagina.goto(p.base + '/ajustes');
      await p.pagina
        .locator('nu-ajustes')
        .getByText('Avisos del dispositivo', { exact: true })
        .click();
      const vista = p.pagina.locator('nu-push-ajustes').filter({ visible: true });
      const activar = vista.getByRole('button', { name: 'Activar avisos', exact: true });
      await expect(activar).toBeEnabled({ timeout: 30000 });
      assert.equal(
        await p.pagina.evaluate(() =>
          Number(localStorage.getItem('nu-prueba-push-solicitudes') ?? '0'),
        ),
        0,
      );
      await activar.click();
      await expect(vista.locator('.estado')).toHaveText('Activos en este dispositivo');
      assert.equal(
        await p.pagina.evaluate(() =>
          Number(localStorage.getItem('nu-prueba-push-solicitudes') ?? '0'),
        ),
        1,
      );
      for (const tema of /** @type {const} */ (['light', 'dark']))
        for (const [width, height] of /** @type {const} */ ([
          [375, 812],
          [768, 1024],
          [1280, 800],
        ])) {
          await p.pagina.setViewportSize({ width, height });
          await p.pagina.emulateMedia({ colorScheme: tema });
          await revisarPago(p.pagina, 'nu-push-ajustes', 'T8.2i');
          await revisar(
            p.pagina,
            'nu-push-ajustes',
            `${tema === 'light' ? 'claro' : 'oscuro'}-${width}x${height}`,
            'T8.2i',
          );
        }
      await p.pagina.reload();
      await expect(vista.locator('.estado')).toHaveText('Activos en este dispositivo', {
        timeout: 30000,
      });
      assert.equal(
        await p.pagina.evaluate(() =>
          Number(localStorage.getItem('nu-prueba-push-solicitudes') ?? '0'),
        ),
        1,
      );
      const retirar = vista.getByRole('button', { name: 'Desactivar avisos', exact: true });
      await retirar.focus();
      await p.pagina.keyboard.press('Enter');
      await expect(vista.locator('.estado')).toHaveText('Desactivados en este dispositivo');
      await enEmpresa(p.cuenta.id, async () =>
        assert.equal(
          (
            await cliente.query(
              'SELECT p.id FROM push_suscripcion p JOIN dispositivo d ON d.id=p.dispositivo_id WHERE d.usuario_id=$1 AND p.activa',
              [p.cuenta.usuario_id],
            )
          ).rowCount,
          0,
        ),
      );
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'permiso bloqueado conserva la bandeja y no intenta suscribir al navegador',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(375, 812, 'dark', 'dueno', 'gratis', { serviceWorkers: 'allow' });
    try {
      await simular(p, 'denied');
      await p.pagina.goto(p.base + '/ajustes/avisos');
      const vista = p.pagina.locator('nu-push-ajustes');
      await expect(
        vista.getByText('El dispositivo bloqueó los avisos. Cambia sus permisos para activarlos.', {
          exact: true,
        }),
      ).toBeVisible({ timeout: 30000 });
      await expect(
        vista.getByRole('button', { name: 'Activar avisos', exact: true }),
      ).toBeDisabled();
      assert.equal(
        await p.pagina.evaluate(() =>
          Number(localStorage.getItem('nu-prueba-push-solicitudes') ?? '0'),
        ),
        0,
      );
      await vista
        .getByRole('link', { name: 'Abrir bandeja de notificaciones', exact: true })
        .click();
      await expect(
        p.pagina.getByRole('heading', { name: 'Notificaciones', exact: true }),
      ).toBeVisible();
    } finally {
      await p.cerrar();
    }
  },
);
test(
  'sin configuración los avisos quedan desactivados y no afectan la consulta de bandeja',
  { timeout: 180000 },
  async () => {
    const p = await abrirCatalogo(1280, 800, 'light');
    try {
      await p.pagina.goto(p.base + '/ajustes/avisos');
      const vista = p.pagina.locator('nu-push-ajustes');
      await expect(
        vista.getByRole('button', { name: 'Comprobar estado', exact: true }),
      ).toBeEnabled();
      await expect(
        vista.getByRole('button', { name: 'Activar avisos', exact: true }),
      ).toBeDisabled();
      await expect(
        vista.getByRole('link', { name: 'Abrir bandeja de notificaciones', exact: true }),
      ).toBeVisible();
      await revisarPago(p.pagina, 'nu-push-ajustes', 'T8.2i');
    } finally {
      await p.cerrar();
    }
  },
);
