import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PETICION_PUBLICA } from '../../core/api-context.js';
import { RegistroPage } from './registro.page.js';

const documentos = {
  borrador: true,
  terminos: { version: 'prueba-2', contenido: 'BORRADOR: términos sintéticos.' },
  encargo: { version: 'prueba-2', contenido: 'BORRADOR: encargo sintético.' },
  aviso_privacidad: {
    version: 'prueba-3',
    integral: 'BORRADOR: aviso sintético integral.',
    simplificado: 'BORRADOR: aviso sintético simplificado.',
  },
};
const datos = {
  nombre: 'Persona sintética',
  nombre_empresa: 'Negocio sintético',
  correo: 'PERSONA@ejemplo.invalid',
  password: 'Frase sintética segura 42',
  acepta_terminos: true,
  acepta_aviso_privacidad: true,
};

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
});
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

async function preparar() {
  const pagina = TestBed.createComponent(RegistroPage).componentInstance;
  const http = TestBed.inject(HttpTestingController);
  const solicitud = http.expectOne('/api/v1/auth/documentos');
  expect(solicitud.request.context.get(PETICION_PUBLICA)).toBe(true);
  solicitud.flush(documentos);
  await Promise.resolve();
  pagina.formulario.setValue(datos);
  return { pagina, http };
}

it('no registra sin ambas aceptaciones explícitas ni con contraseña común', async () => {
  const { pagina, http } = await preparar();
  pagina.formulario.controls.acepta_terminos.setValue(false);
  await pagina.registrar();
  http.expectNone('/api/v1/auth/registro');
  expect(pagina.formulario.controls.acepta_terminos.touched).toBe(true);
  pagina.formulario.controls.acepta_terminos.setValue(true);
  pagina.formulario.controls.password.setValue('password123');
  await pagina.registrar();
  http.expectNone('/api/v1/auth/registro');
  expect(pagina.formulario.controls.password.invalid).toBe(true);
});
it('envía las versiones recibidas del API y borra los campos al terminar', async () => {
  const { pagina, http } = await preparar();
  const pendiente = pagina.registrar();
  const solicitud = http.expectOne('/api/v1/auth/registro');
  expect(solicitud.request.body).toEqual({
    ...datos,
    correo: 'persona@ejemplo.invalid',
    terminos_version: 'prueba-2',
    aviso_privacidad_version: 'prueba-3',
  });
  solicitud.flush({ mensaje: 'Revisa el correo para verificar tu cuenta.' });
  await pendiente;
  expect(pagina.mensaje()).toContain('Revisa el correo');
  expect(pagina.formulario.controls.password.value).toBe('');
  await pagina.registrar();
  http.expectNone('/api/v1/auth/registro');
});
it('el conflicto de documentos exige recargarlos y volver a aceptar', async () => {
  const { pagina, http } = await preparar();
  const pendiente = pagina.registrar();
  http.expectOne('/api/v1/auth/registro').flush(
    {
      type: 'about:blank',
      title: 'Conflicto',
      status: 409,
      code: 'VERSION_CONFLICT',
      detail: 'Los documentos cambiaron. Revísalos.',
    },
    { status: 409, statusText: 'Conflict' },
  );
  await pendiente;
  expect(pagina.documentos()).toBeNull();
  expect(pagina.formulario.controls.acepta_terminos.value).toBe(false);
  expect(pagina.formulario.controls.acepta_aviso_privacidad.value).toBe(false);
  expect(pagina.error()).toBe('Los documentos cambiaron. Revísalos.');
  await pagina.registrar();
  http.expectNone('/api/v1/auth/registro');
  const recarga = pagina.cargarDocumentos();
  http
    .expectOne('/api/v1/auth/documentos')
    .flush({ ...documentos, terminos: { ...documentos.terminos, version: 'prueba-4' } });
  await recarga;
  expect(pagina.documentos()?.terminos.version).toBe('prueba-4');
  expect(pagina.formulario.controls.acepta_terminos.value).toBe(false);
});
it('rechaza documentos inválidos antes de permitir el registro y permite reintentar', async () => {
  const pagina = TestBed.createComponent(RegistroPage).componentInstance;
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/api/v1/auth/documentos').flush({ borrador: false });
  await Promise.resolve();
  await Promise.resolve();
  expect(pagina.documentos()).toBeNull();
  expect(pagina.error()).toContain('no válidos');
  const recarga = pagina.cargarDocumentos();
  http.expectOne('/api/v1/auth/documentos').flush(documentos);
  await recarga;
  expect(pagina.error()).toBe('');
});
it('no duplica registros durante un envío', async () => {
  const { pagina, http } = await preparar();
  const pendiente = pagina.registrar();
  await pagina.registrar();
  http.expectOne('/api/v1/auth/registro').flush({ mensaje: 'Revisa el correo.' });
  await pendiente;
});
