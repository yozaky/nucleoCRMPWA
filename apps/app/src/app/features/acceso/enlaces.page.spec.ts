import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/api-error.js';
import { SessionService } from '../../core/session.service.js';
import { ConfirmarEnlacePage } from './confirmar-enlace.page.js';
import { SolicitarEnlacePage } from './solicitar-enlace.page.js';
import { tokenDesdeFragmento } from './token-enlace.js';

const token = 'a'.repeat(43);
let fragmento: BehaviorSubject<string | null>;
const replaceState = vi.fn();
const revocar = vi.fn<() => Promise<void>>();
beforeEach(() => {
  fragmento = new BehaviorSubject<string | null>(`token=${token}`);
  replaceState.mockReset();
  revocar.mockReset().mockResolvedValue();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { fragment: fragmento } },
      { provide: Location, useValue: { path: () => '/acceso/verificar', replaceState } },
      {
        provide: SessionService,
        useValue: { contextoActual: () => 8, tokenActual: () => 'sesion-anterior', revocar },
      },
    ],
  });
});
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

it('lee solo un token válido del fragmento y rechaza parámetros ambiguos', () => {
  expect(tokenDesdeFragmento(`token=${token}`)).toBe(token);
  for (const fragment of [
    null,
    '',
    'token=corto',
    `token=${token}&token=${token}`,
    `token=${token}&otro=valor`,
    'token=%3Cscript%3E',
  ])
    expect(tokenDesdeFragmento(fragment)).toBeNull();
});

it.each([
  ['recuperar', '/auth/olvide-password'],
  ['verificar', '/auth/reenviar-verificacion'],
] as const)(
  'solicita el enlace de %s con correo validado y respuesta uniforme',
  async (modo, ruta) => {
    const fixture = TestBed.createComponent(SolicitarEnlacePage);
    fixture.componentRef.setInput('modo', modo);
    const pagina = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    pagina.correo.setValue('correo-invalido');
    await pagina.solicitar();
    http.expectNone(`/api/v1${ruta}`);
    pagina.correo.setValue('PERSONA@ejemplo.invalid');
    const pendiente = pagina.solicitar();
    await pagina.solicitar();
    const peticion = http.expectOne(`/api/v1${ruta}`);
    expect(peticion.request.body).toEqual({ correo: 'persona@ejemplo.invalid' });
    peticion.flush({
      mensaje: 'Si la cuenta puede recibir este enlace, lo enviaremos a su correo.',
    });
    await pendiente;
    expect(pagina.correo.value).toBe('');
    expect(pagina.mensaje()).toContain('Si la cuenta');
  },
);

function preparar(modo: 'verificar' | 'restablecer' = 'verificar') {
  const fixture = TestBed.createComponent(ConfirmarEnlacePage);
  fixture.componentRef.setInput('modo', modo);
  return { pagina: fixture.componentInstance, http: TestBed.inject(HttpTestingController) };
}

it('retira el token de la dirección y espera una confirmación explícita', async () => {
  const { pagina, http } = preparar();
  expect(replaceState).toHaveBeenCalledWith('/acceso/verificar');
  expect(pagina.tieneToken()).toBe(true);
  http.expectNone('/api/v1/auth/verificar-correo');
  const pendiente = pagina.confirmar();
  await pagina.confirmar();
  const peticion = http.expectOne('/api/v1/auth/verificar-correo');
  expect(peticion.request.body).toEqual({ token });
  peticion.flush({ mensaje: 'Correo verificado. Ya puedes iniciar sesión.' });
  await pendiente;
  expect(pagina.tieneToken()).toBe(false);
  expect(revocar).not.toHaveBeenCalled();
});
it('no consume enlaces ausentes, inválidos ni abandonados', async () => {
  fragmento.next('token=corto');
  const { pagina, http } = preparar();
  await pagina.confirmar();
  http.expectNone('/api/v1/auth/verificar-correo');
  expect(pagina.error()).toContain('no es válido');
  fragmento.next(`token=${token}`);
  expect(pagina.tieneToken()).toBe(true);
  pagina.ionViewDidLeave();
  await pagina.confirmar();
  http.expectNone('/api/v1/auth/verificar-correo');
});
it('un enlace usado o vencido ofrece solicitar otro y no se vuelve a enviar', async () => {
  const { pagina, http } = preparar();
  const pendiente = pagina.confirmar();
  http.expectOne('/api/v1/auth/verificar-correo').flush(
    {
      type: 'about:blank',
      title: 'Solicitud inválida',
      status: 400,
      code: 'VALIDACION',
      detail: 'El enlace venció o ya fue utilizado.',
    },
    { status: 400, statusText: 'Bad Request' },
  );
  await pendiente;
  expect(pagina.error()).toContain('venció');
  await pagina.confirmar();
  http.expectNone('/api/v1/auth/verificar-correo');
});
it('valida la nueva contraseña y limpia la sesión anterior después del cambio', async () => {
  const { pagina, http } = preparar('restablecer');
  pagina.password.setValue('password123');
  await pagina.confirmar();
  http.expectNone('/api/v1/auth/restablecer-password');
  pagina.password.setValue('Otra frase sintética segura 84');
  const pendiente = pagina.confirmar();
  const peticion = http.expectOne('/api/v1/auth/restablecer-password');
  expect(peticion.request.body).toEqual({ token, password: 'Otra frase sintética segura 84' });
  peticion.flush({ mensaje: 'Contraseña actualizada. Inicia sesión.' });
  await pendiente;
  expect(revocar).toHaveBeenCalledWith(8, 'sesion-anterior');
  expect(pagina.password.value).toBe('');
});
it('conserva el cambio confirmado aunque falle la limpieza local y no consume el token otra vez', async () => {
  const { pagina, http } = preparar('restablecer');
  revocar.mockRejectedValueOnce(
    new ApiError(500, 'ALMACEN_NO_DISPONIBLE', 'No se pudo limpiar el almacén seguro.'),
  );
  pagina.password.setValue('Otra frase sintética segura 84');
  const pendiente = pagina.confirmar();
  http
    .expectOne('/api/v1/auth/restablecer-password')
    .flush({ mensaje: 'Contraseña actualizada. Inicia sesión.' });
  await pendiente;
  expect(pagina.mensaje()).toContain('actualizada');
  expect(pagina.error()).toContain('almacén');
  expect(pagina.tieneToken()).toBe(false);
});
it('una respuesta anterior no consume el nuevo enlace abierto durante la petición', async () => {
  const { pagina, http } = preparar();
  const pendiente = pagina.confirmar();
  const peticion = http.expectOne('/api/v1/auth/verificar-correo');
  fragmento.next(`token=${'b'.repeat(43)}`);
  peticion.flush({ mensaje: 'Correo verificado.' });
  await pendiente;
  expect(pagina.mensaje()).toBe('');
  expect(pagina.tieneToken()).toBe(true);
});
