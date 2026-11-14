import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error.js';
import { PETICION_PUBLICA } from './api-context.js';
import { errorApiInterceptor, versionInterceptor } from './api.interceptors.js';
import { SessionService } from './session.service.js';
import { sessionInterceptor } from './session.interceptor.js';

const original = 'a'.repeat(120);
const renovado = 'b'.repeat(120);
function preparar() {
  let token: string | null = original;
  let contexto = 1;
  const session = {
    tokenActual: () => token,
    contextoActual: () => contexto,
    estado: () => (token ? 'activa' : 'sin-sesion'),
    fallo: () => null,
    restaurar: vi.fn(async () => {}),
    requiereRenovacion: vi.fn(() => false),
    renovar: vi.fn(async (_rechazado?: string) => {
      void _rechazado;
      token = renovado;
      return renovado;
    }),
    revocar: vi.fn(async (_contexto: number, _token?: string) => {
      void _contexto;
      void _token;
      token = null;
    }),
  };
  const navegar = vi.fn(async () => true);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(
        withInterceptors([errorApiInterceptor, versionInterceptor, sessionInterceptor]),
      ),
      provideHttpClientTesting(),
      { provide: SessionService, useValue: session },
      { provide: Router, useValue: { navigateByUrl: navegar } },
    ],
  });
  return {
    session,
    navegar,
    http: TestBed.inject(HttpTestingController),
    cliente: TestBed.inject(HttpClient),
    cambiarContexto: () => {
      contexto++;
    },
    quitarToken: () => {
      token = null;
    },
  };
}
const esperar = (http: HttpTestingController, ruta: string) =>
  vi.waitFor(() => http.expectOne(ruta));
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

describe('interceptor de sesión del API', () => {
  it('envía JWT solamente al API y espera la restauración', async () => {
    const { cliente, http, session } = preparar();
    const promesa = firstValueFrom(cliente.get('/api/v1/clientes'));
    const req = await esperar(http, '/api/v1/clientes');
    expect(session.restaurar).toHaveBeenCalledOnce();
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${original}`);
    expect(req.request.headers.get('X-App-Version')).toBe('1.0.0');
    req.flush([]);
    await promesa;
  });
  it('renueva una vez al recibir 401 y repite el mismo cuerpo y clave idempotente', async () => {
    const { cliente, http, session } = preparar();
    const body = { monto: '100.00' };
    const promesa = firstValueFrom(
      cliente.post('/api/v1/pagos', body, { headers: { 'Idempotency-Key': 'clave-sintetica' } }),
    );
    (await esperar(http, '/api/v1/pagos')).flush({}, { status: 401, statusText: 'Unauthorized' });
    const repetida = await esperar(http, '/api/v1/pagos');
    expect(repetida.request.headers.get('Authorization')).toBe(`Bearer ${renovado}`);
    expect(repetida.request.headers.get('Idempotency-Key')).toBe('clave-sintetica');
    expect(repetida.request.body).toEqual(body);
    repetida.flush({ aplicada: true });
    await promesa;
    expect(session.renovar).toHaveBeenCalledExactlyOnceWith(original);
  });
  it('un segundo 401 revoca el mismo contexto, va a acceso y termina sin bucle', async () => {
    const { cliente, http, session, navegar } = preparar();
    const promesa = firstValueFrom(cliente.get('/api/v1/clientes'));
    const comprobar = expect(promesa).rejects.toMatchObject({ status: 401 });
    (await esperar(http, '/api/v1/clientes')).flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );
    (await esperar(http, '/api/v1/clientes')).flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );
    await comprobar;
    expect(session.renovar).toHaveBeenCalledOnce();
    expect(session.revocar).toHaveBeenCalledExactlyOnceWith(1, renovado);
    expect(navegar).toHaveBeenCalledExactlyOnceWith('/acceso', { replaceUrl: true });
    http.expectNone('/api/v1/clientes');
  });
  it.each([403, 409, 426])(
    'conserva el error %s sin rotar ni repetir escrituras',
    async (status) => {
      const { cliente, http, session, navegar } = preparar();
      const promesa = firstValueFrom(cliente.post('/api/v1/pagos', { monto: '100.00' }));
      const comprobar = expect(promesa).rejects.toMatchObject({ status });
      (await esperar(http, '/api/v1/pagos')).flush({}, { status, statusText: 'Error' });
      await comprobar;
      expect(session.renovar).not.toHaveBeenCalled();
      expect(session.revocar).not.toHaveBeenCalled();
      expect(navegar).not.toHaveBeenCalled();
    },
  );
  it.each([
    '/api/v1/auth/login',
    '/api/v1/auth/refresh',
    '/api/v1/invitaciones/aceptar',
    'https://ajeno.invalid/api/v1/me',
  ])('no adjunta JWT ni renueva un error de %s', async (ruta) => {
    const { cliente, http, session } = preparar();
    const promesa = firstValueFrom(cliente.post(ruta, {}));
    const comprobar = expect(promesa).rejects.toBeDefined();
    const req = http.expectOne(ruta);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
    await comprobar;
    expect(session.restaurar).not.toHaveBeenCalled();
    expect(session.renovar).not.toHaveBeenCalled();
  });
  it('permite contexto público para comprobar /me sin volver a entrar a la sesión', async () => {
    const { cliente, http, session } = preparar();
    const promesa = firstValueFrom(
      cliente.get('/api/v1/me', {
        context: new HttpContext().set(PETICION_PUBLICA, true),
        headers: { Authorization: `Bearer ${renovado}` },
      }),
    );
    const req = http.expectOne('/api/v1/me');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${renovado}`);
    req.flush({});
    await promesa;
    expect(session.restaurar).not.toHaveBeenCalled();
  });
  it('no repite una operación bajo otra cuenta si la sesión cambió mientras renovaba', async () => {
    const { cliente, http, session, cambiarContexto } = preparar();
    session.renovar.mockImplementationOnce(async () => {
      cambiarContexto();
      return renovado;
    });
    const promesa = firstValueFrom(cliente.post('/api/v1/pagos', { monto: '100.00' }));
    const comprobar = expect(promesa).rejects.toMatchObject({
      status: 409,
      code: 'ESTADO_INVALIDO',
    });
    (await esperar(http, '/api/v1/pagos')).flush({}, { status: 401, statusText: 'Unauthorized' });
    await comprobar;
    http.expectNone('/api/v1/pagos');
    expect(session.revocar).not.toHaveBeenCalled();
  });
  it('no entra en otra renovación cuando renovar devuelve 401', async () => {
    const { cliente, http, session } = preparar();
    session.renovar.mockRejectedValueOnce(
      new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.'),
    );
    const promesa = firstValueFrom(cliente.get('/api/v1/clientes'));
    const comprobar = expect(promesa).rejects.toMatchObject({ status: 401 });
    (await esperar(http, '/api/v1/clientes')).flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );
    await comprobar;
    expect(session.renovar).toHaveBeenCalledOnce();
  });
  it('renueva antes de enviar si el token está por vencer', async () => {
    const { cliente, http, session } = preparar();
    session.requiereRenovacion.mockReturnValue(true);
    const promesa = firstValueFrom(cliente.get('/api/v1/clientes'));
    const req = await esperar(http, '/api/v1/clientes');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${renovado}`);
    req.flush([]);
    await promesa;
    expect(session.renovar).toHaveBeenCalledOnce();
  });
});
