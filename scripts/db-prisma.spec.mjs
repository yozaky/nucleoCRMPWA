import assert from 'node:assert/strict';
import { test } from 'node:test';
import { opcionesPrisma } from './db-prisma.mjs';

test('selecciona únicamente bases de Núcleo y acciones permitidas', () => {
  assert.deepEqual(opcionesPrisma([]), { comando: 'generate', base: 'nucleo_dev' });
  assert.deepEqual(opcionesPrisma(['migrate', '--test']), {
    comando: 'migrate',
    base: 'nucleo_test',
  });
  assert.deepEqual(opcionesPrisma(['migrate', '--dev']), {
    comando: 'migrate',
    base: 'nucleo_dev',
  });
  assert.equal(opcionesPrisma(['validate']).comando, 'validate');
  assert.equal(opcionesPrisma(['format']).comando, 'format');
});

test('rechaza acciones destructivas, conexiones y argumentos adicionales', () => {
  for (const argumentos of [
    ['reset'],
    ['db', 'push'],
    ['migrate', '--url=secreto-sintetico'],
    ['migrate', '--test', '--dev'],
    ['generate', '--test'],
    ['validate', '--schema=ajeno'],
    ['migrate', 'postgres'],
  ]) {
    assert.throws(() => opcionesPrisma(argumentos), {
      message: 'Usa generate, validate, format o migrate [--dev|--test].',
    });
  }
});
