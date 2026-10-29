import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsearArgumentos } from './admin-cambiar-plan.mjs';

test('parsearArgumentos: valida argumentos mínimos', () => {
  assert.throws(() => parsearArgumentos([]), /Uso: pnpm admin:cambiar-plan/);
  assert.throws(
    () => parsearArgumentos(['0199ab00-0000-7000-8000-000000000001']),
    /Uso: pnpm admin:cambiar-plan/,
  );
});

test('parsearArgumentos: valida nombres de plan válidos', () => {
  assert.throws(
    () => parsearArgumentos(['0199ab00-0000-7000-8000-000000000001', 'plan_falso']),
    /Plan inválido: "plan_falso"/,
  );
});

test('parsearArgumentos: procesa empresa_id y plan válido con valores por omisión', () => {
  const parsed = parsearArgumentos(['0199ab00-0000-7000-8000-000000000001', 'negocio']);
  assert.equal(parsed.empresa, '0199ab00-0000-7000-8000-000000000001');
  assert.equal(parsed.plan, 'negocio');
  assert.equal(parsed.motivo, 'Cambio de plan por consola administrativa (CLI)');
  assert.equal(parsed.base, 'nucleo_dev');
});

test('parsearArgumentos: admite motivo personalizado y bandera --test', () => {
  const parsed = parsearArgumentos([
    'Mi Empresa SA',
    'crece',
    'Solicitud formal del cliente por ticket 452',
    '--test',
  ]);
  assert.equal(parsed.empresa, 'Mi Empresa SA');
  assert.equal(parsed.plan, 'crece');
  assert.equal(parsed.motivo, 'Solicitud formal del cliente por ticket 452');
  assert.equal(parsed.base, 'nucleo_test');
});
