import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
const req = createRequire(new URL('../apps/api/package.json', import.meta.url));
test('SDK FCM inicia con credencial sintética explícita sin enviar ni requerir postinstall', async () => {
  /** @type {typeof import('../apps/api/node_modules/firebase-admin/lib/app/index.js')} */ const {
    initializeApp,
    cert,
    deleteApp,
  } = req('firebase-admin/app');
  /** @type {typeof import('../apps/api/node_modules/firebase-admin/lib/messaging/index.js')} */ const {
    getMessaging,
  } = req('firebase-admin/messaging');
  const par = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const app = initializeApp(
    {
      credential: cert({
        projectId: 'sintetico',
        clientEmail: 'prueba@ejemplo.invalid',
        privateKey: par.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      }),
      projectId: 'sintetico',
    },
    'nucleo-prueba-sin-red',
  );
  try {
    assert.equal(typeof getMessaging(app).send, 'function');
  } finally {
    await deleteApp(app);
  }
});
