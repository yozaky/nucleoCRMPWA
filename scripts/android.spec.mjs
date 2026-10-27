import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { accionAndroid, entornoAndroid, prepararAndroid } from './android.mjs';

test('Android solo admite sync o debug sin argumentos adicionales ni instalación', () => {
  assert.equal(accionAndroid(['sync']), 'sync');
  assert.equal(accionAndroid(['debug']), 'debug');
  for (const args of [[], ['run'], ['debug', '--release'], ['sync', ';'], ['open']])
    assert.throws(() => accionAndroid(args));
});

test('un fallo de sincronización interrumpe debug antes de iniciar Gradle', async () => {
  let llamadas = 0;
  await assert.rejects(
    prepararAndroid(['debug'], async (paso) => {
      llamadas++;
      assert.deepEqual(paso.argumentos.slice(-2), ['sync', 'android']);
      throw new Error('Fallo sintético');
    }),
    /Fallo sintético/,
  );
  assert.equal(llamadas, 1);
});

test('el entorno de compilación respeta selección explícita sin cambiar el proceso', () => {
  const entrada = {
    NUCLEO_JAVA_HOME: path.resolve('tmp/jdk sintetico'),
    PATH: 'ruta sintética',
    ANDROID_SDK_ROOT: path.resolve('tmp/sdk sintetico'),
  };
  const copia = entornoAndroid(entrada);
  assert.equal(copia['JAVA_HOME'], entrada.NUCLEO_JAVA_HOME);
  assert.equal(copia['ANDROID_HOME'], entrada.ANDROID_SDK_ROOT);
  assert.ok(copia['PATH']?.startsWith(path.join(entrada.NUCLEO_JAVA_HOME, 'bin') + path.delimiter));
  assert.equal(entrada.PATH, 'ruta sintética');
});
