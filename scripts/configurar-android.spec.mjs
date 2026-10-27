import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import {
  validarOrigenAndroid,
  htmlAndroid,
  validarFirebaseAndroid,
} from './configurar-android.mjs';

test('FCM queda apagado sin archivo y valida el destino sin reflejar su contenido', () => {
  assert.equal(validarFirebaseAndroid(undefined), false);
  const config = {
    project_info: { project_id: 'negocio-sintetico', project_number: '123456789012' },
    client: [
      {
        client_info: {
          mobilesdk_app_id: '1:123456789012:android:abcdef12',
          android_client_info: { package_name: 'mx.nucleo.app' },
        },
        api_key: [{ current_key: 'clave-sintetica-sin-valor-real' }],
      },
    ],
  };
  assert.equal(validarFirebaseAndroid(config), true);
  for (const invalido of [
    null,
    {},
    { ...config, project_info: { project_id: 'privado' } },
    { ...config, client: [{ client_info: { android_client_info: { package_name: 'otra.app' } } }] },
  ])
    assert.throws(() => validarFirebaseAndroid(invalido), {
      message: /google-services.json.*mx.nucleo.app/,
    });
});

test('el empaquetado rechaza orígenes inseguros antes de cambiar archivos', () => {
  assert.equal(validarOrigenAndroid('https://api.ejemplo.invalid'), 'https://api.ejemplo.invalid');
  for (const valor of [
    undefined,
    '',
    'http://api.ejemplo.invalid',
    'https://localhost',
    'https://api.ejemplo.invalid/',
    'https://u:p@api.ejemplo.invalid',
    'https://api.ejemplo.invalid?secreto=valor',
    'https://api.ejemplo.invalid/ruta',
  ])
    assert.throws(() => validarOrigenAndroid(valor), /NUCLEO_API_ORIGIN/);
});

test('la política nativa permite solo el API configurado y el hash real del primer pintado', () => {
  const contenido = '\nlocalStorage.getItem("nu-tema");\n';
  const html = `<head><meta charset="utf-8" /></head><script id="nu-tema-inicial">${contenido}</script>`;
  const salida = htmlAndroid(html, 'https://api.ejemplo.invalid');
  assert.ok(salida.includes("connect-src 'self' https://api.ejemplo.invalid"));
  assert.ok(salida.includes(`'sha256-${createHash('sha256').update(contenido).digest('base64')}'`));
  assert.equal(salida.includes("script-src 'unsafe-inline'"), false);
  assert.throws(
    () => htmlAndroid('<html></html>', 'https://api.ejemplo.invalid'),
    /primer pintado/,
  );
});
