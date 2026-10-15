import assert from 'node:assert/strict';
import test from 'node:test';
import { validarUrlLocal } from './db-local.mjs';

const claveFalsa = 'clave-sintetica-para-pruebas';

test('acepta los roles y las bases de Núcleo únicamente en el servidor local', () => {
  for (const protocolo of ['postgres', 'postgresql']) {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      for (const puerto of ['', ':5432']) {
        for (const rol of /** @type {const} */ (['nucleo_app', 'nucleo_migrator'])) {
          for (const base of /** @type {const} */ (['nucleo_dev', 'nucleo_test'])) {
            const valor = `${protocolo}://${rol}:${claveFalsa}@${host}${puerto}/${base}`;
            const url = validarUrlLocal(valor, rol, base);
            assert.ok(url instanceof URL);
            assert.equal(url.username, rol);
            assert.equal(url.pathname, `/${base}`);
            assert.equal(url.password, claveFalsa);
          }
        }
      }
    }
  }
  assert.doesNotThrow(() =>
    validarUrlLocal(`postgres://postgres:${claveFalsa}@localhost/postgres`, 'postgres', 'postgres'),
  );
});

test('conserva las contraseñas codificadas sin alterar sus caracteres especiales', () => {
  const claveEspecial = 'clave-falsa:con@barra/porcentaje% y numeral#';
  const url = validarUrlLocal(
    `postgres://nucleo_app:${encodeURIComponent(claveEspecial)}@localhost/nucleo_dev`,
    'nucleo_app',
    'nucleo_dev',
  );
  assert.equal(decodeURIComponent(url.password), claveEspecial);
});

test('rechaza destinos remotos, nombres engañosos y otro puerto', () => {
  for (const destino of [
    'ejemplo.invalid',
    '192.0.2.1',
    'localhost.ejemplo.invalid',
    '127.0.0.2',
    '[::ffff:127.0.0.1]',
    'localhost:5433',
  ]) {
    assert.throws(() =>
      validarUrlLocal(
        `postgres://nucleo_app:${claveFalsa}@${destino}/nucleo_dev`,
        'nucleo_app',
        'nucleo_dev',
      ),
    );
  }
});

test('rechaza otro rol, otra base y opciones que puedan cambiar el destino', () => {
  const prefijo = `postgres://nucleo_app:${claveFalsa}@localhost`;
  const valores = [
    `postgres://postgres:${claveFalsa}@localhost/nucleo_dev`,
    `postgres://otro_rol:${claveFalsa}@localhost/nucleo_dev`,
    `${prefijo}/postgres`,
    `${prefijo}/nucleo_test`,
    `${prefijo}/otra_base`,
    `${prefijo}/nucleo_dev/otra_base`,
    `${prefijo}/nucleo_dev?host=ejemplo.invalid`,
    `${prefijo}/nucleo_dev?user=postgres`,
    `${prefijo}/nucleo_dev?sslmode=disable`,
    `${prefijo}/nucleo_dev#fragmento`,
    `http://nucleo_app:${claveFalsa}@localhost/nucleo_dev`,
    'postgres://nucleo_app@localhost/nucleo_dev',
  ];
  for (const valor of valores) {
    assert.throws(() => validarUrlLocal(valor, 'nucleo_app', 'nucleo_dev'));
  }
});

test('los errores de configuración no exponen las credenciales recibidas', () => {
  const valores = [
    undefined,
    '',
    `entrada-invalida-${claveFalsa}`,
    `postgres://nucleo_app:${claveFalsa}@ejemplo.invalid/nucleo_dev`,
    `postgres://%ZZ:${claveFalsa}@localhost/nucleo_dev`,
  ];
  for (const valor of valores) {
    assert.throws(
      () => validarUrlLocal(valor, 'nucleo_app', 'nucleo_dev'),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(!error.message.includes(claveFalsa));
        assert.ok(!error.stack?.includes(claveFalsa));
        return true;
      },
    );
  }
});
