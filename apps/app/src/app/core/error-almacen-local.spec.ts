import { expect, it } from 'vitest';
import { ApiError } from './api-error.js';
import { errorAlmacenLocal } from './error-almacen-local.js';

it.each([
  ['SecurityError', 'El navegador no permite'],
  ['MissingAPIError', 'El navegador no permite'],
  ['QuotaExceededError', 'No hay espacio'],
  ['VersionError', 'versión más reciente'],
  ['SchemaError', 'estructura de los datos'],
  ['NotFoundError', 'estructura de los datos'],
  ['DatabaseClosedError', 'Recarga la aplicación'],
  ['UnknownError', 'Recarga la aplicación'],
])('comunica %s sin copiar mensajes ni datos privados', (name, mensaje) => {
  const resultado = errorAlmacenLocal(
    { name, message: 'usuario-privado@ejemplo.invalid /token/secreto' },
    'consulta',
  );
  expect(resultado.code).toBe('ALMACEN_NO_DISPONIBLE');
  expect(resultado.status).toBe(503);
  expect(resultado.message).toContain(mensaje);
  expect(resultado.message).toContain(`consulta/${name}`);
  expect(resultado.message).not.toContain('privado');
  expect(resultado.message).not.toContain('secreto');
});

it('reconoce la causa de Dexie sin duplicar un error ya clasificado', () => {
  const r = errorAlmacenLocal(
    { name: 'OpenFailedError', inner: { name: 'SecurityError', message: 'Dato privado' } },
    'apertura',
  );
  expect(r.message).toContain('apertura/SecurityError');
  expect(errorAlmacenLocal(r, 'consulta')).toBe(r);
});

it('los nombres desconocidos y las causas circulares no revelan información', () => {
  const causa: { name: string; cause?: unknown } = { name: 'dato-privado' };
  causa.cause = causa;
  expect(errorAlmacenLocal(causa, 'carga').message).toContain('carga/Desconocido');
  expect(errorAlmacenLocal(causa, 'carga').message).not.toContain('dato-privado');
  expect(
    errorAlmacenLocal(new ApiError(500, 'ERROR_INTERNO', 'Dato privado'), 'limpieza').message,
  ).not.toContain('Dato privado');
});
