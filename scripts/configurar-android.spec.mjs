import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { validarOrigenAndroid, htmlAndroid } from './configurar-android.mjs';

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
