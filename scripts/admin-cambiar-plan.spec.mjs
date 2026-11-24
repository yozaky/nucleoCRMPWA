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

test('parsearArgumentos valida el fin y la gracia antes de conectarse', () => {
  const fin = '2027-01-01T00:00:00-06:00';
  const gracia = '2027-01-08T00:00:00-06:00';
  const empresa = '0199ab00-0000-7000-8000-000000000001';
  const plan = [empresa, 'inicio'];
  const parsed = parsearArgumentos([...plan, `--fin=${fin}`, `--gracia=${gracia}`]);
  assert.equal(parsed.fin, fin);
  assert.equal(parsed.gracia, gracia);
  assert.throws(() => parsearArgumentos([...plan, `--gracia=${gracia}`]), /requiere un fin/);
  assert.throws(() => parsearArgumentos([...plan, '--fin=2027-01-01']), /incluir hora/);
  assert.throws(
    () => parsearArgumentos([...plan, `--fin=${fin}`, `--fin=${gracia}`]),
    /sola fecha/,
  );
  assert.throws(() => parsearArgumentos([empresa, 'gratis', `--fin=${fin}`]), /no admite fechas/);
  assert.throws(() => parsearArgumentos([...plan, `--finn=${fin}`]), /Usa solo las opciones/);
});
