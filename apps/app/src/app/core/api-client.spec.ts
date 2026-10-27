import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authMensajeRespuestaSchema } from 'shared';
import { ApiClient } from './api-client.js';
import { API_ORIGIN, APP_VERSION, PETICION_PUBLICA, ERROR_SILENCIOSO } from './api-context.js';
import { ApiError, normalizarErrorApi } from './api-error.js';
import { AvisosService } from './avisos.service.js';
import { errorApiInterceptor, versionInterceptor } from './api.interceptors.js';

beforeEach(() =>
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorApiInterceptor, versionInterceptor])),
      provideHttpClientTesting(),
      { provide: APP_VERSION, useValue: '0.1.0' },
    ],
  }),
);
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

describe('cliente HTTP del API', () => {
  it('exporta un binario privado por POST con cuerpo y versión, sin datos en URL', async () => {
    const body = { solicitud_id: '019c0e63-0000-7000-8000-000000000001' };
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).postBlob('/clientes/ejemplo/exportar-datos/pdf', body),
    );
    const req = TestBed.inject(HttpTestingController).expectOne(
      '/api/v1/clientes/ejemplo/exportar-datos/pdf',
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    expect(req.request.context.get(PETICION_PUBLICA)).toBe(false);
    expect(req.request.headers.get('X-App-Version')).toBe('0.1.0');
    const b = new Blob(['%PDF-1.7\n%%EOF'], { type: 'application/pdf' });
    req.flush(b);
    expect(await promesa).toBe(b);
  });
  it('descarga binarios privados con versión y sin marcar petición pública', async () => {
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).blob('/productos/imagen', { variante: 'miniatura' }),
    );
    const req = TestBed.inject(HttpTestingController).expectOne(
      '/api/v1/productos/imagen?variante=miniatura',
    );
    expect(req.request.responseType).toBe('blob');
    expect(req.request.context.get(PETICION_PUBLICA)).toBe(false);
    expect(req.request.headers.get('X-App-Version')).toBe('0.1.0');
    const blob = new Blob(['imagen sintética'], { type: 'image/webp' });
    req.flush(blob);
    expect(await promesa).toBe(blob);
  });
  it('clasifica 504 del worker/proxy como servidor inaccesible sin reflejar el cuerpo', async () => {
    const fallo = await normalizarErrorApi(
      new HttpErrorResponse({
        status: 504,
        error: 'Información privada sintética',
      }),
    );
    expect(fallo).toMatchObject({ status: 504, code: 'SIN_CONEXION' });
    expect(fallo.message).not.toContain('privada');
  });
  it('envía versión, parámetros, idempotencia y contexto sin alterar el cuerpo', async () => {
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).request('POST', '/auth/login', authMensajeRespuestaSchema, {
        body: { correo: 'sintetico@example.invalid' },
        params: { limit: 50 },
        publica: true,
        silenciosa: true,
        idempotencia: 'operacion-sintetica',
      }),
    );
    const req = TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/login?limit=50');
    expect(req.request.headers.get('X-App-Version')).toBe('0.1.0');
    expect(req.request.headers.get('Idempotency-Key')).toBe('operacion-sintetica');
    expect(req.request.context.get(PETICION_PUBLICA)).toBe(true);
    expect(req.request.context.get(ERROR_SILENCIOSO)).toBe(true);
    expect(req.request.body).toEqual({ correo: 'sintetico@example.invalid' });
    req.flush({ mensaje: 'Acceso comprobado.' });
    expect(await promesa).toEqual({ mensaje: 'Acceso comprobado.' });
  });

  it('valida la respuesta y descarta cuerpos inesperados sin conservarlos en el error', async () => {
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).request('GET', '/me', authMensajeRespuestaSchema),
    );
    const comprobacion = expect(promesa).rejects.toMatchObject({
      code: 'RESPUESTA_INVALIDA',
      status: 502,
    });
    TestBed.inject(HttpTestingController).expectOne('/api/v1/me').flush({ secreto: 'no-mostrar' });
    await comprobacion;
    expect(TestBed.inject(AvisosService).lista()[0]?.mensaje).toContain('datos no válidos');
  });

  it.each([false, true])('respeta el manejo silencioso de errores HTTP: %s', async (silenciosa) => {
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).request('GET', '/me', authMensajeRespuestaSchema, { silenciosa }),
    );
    const comprobar = expect(promesa).rejects.toMatchObject({ status: 403 });
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/me')
      .flush({}, { status: 403, statusText: 'Forbidden' });
    await comprobar;
    expect(TestBed.inject(AvisosService).lista()).toHaveLength(silenciosa ? 0 : 1);
  });

  it.each([
    'https://ajeno.invalid/clientes',
    '//ajeno.invalid/x',
    '/../auth',
    '/%2e%2e/auth',
    '/clientes?q=x',
    '/clientes#x',
    '/clientes\\x',
  ])('rechaza la ruta %s antes de enviar', async (ruta) => {
    await expect(
      firstValueFrom(TestBed.inject(ApiClient).request('GET', ruta, authMensajeRespuestaSchema)),
    ).rejects.toThrow('ruta del API');
  });

  it('solo añade cabeceras y normaliza errores del API configurado', async () => {
    const promesa = firstValueFrom(
      TestBed.inject(HttpClient).get('https://ajeno.invalid/api/v1/me'),
    );
    const comprobacion = expect(promesa).rejects.toBeInstanceOf(HttpErrorResponse);
    const req = TestBed.inject(HttpTestingController).expectOne('https://ajeno.invalid/api/v1/me');
    expect(req.request.headers.has('X-App-Version')).toBe(false);
    req.flush('error externo', { status: 403, statusText: 'Forbidden' });
    await comprobacion;
  });

  it('admite un origen HTTPS explícito para Android', async () => {
    TestBed.overrideProvider(API_ORIGIN, { useValue: 'https://api.example.invalid' });
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).request('GET', '/health', authMensajeRespuestaSchema),
    );
    const req = TestBed.inject(HttpTestingController).expectOne(
      'https://api.example.invalid/api/v1/health',
    );
    expect(req.request.headers.get('X-App-Version')).toBe('0.1.0');
    req.flush({ mensaje: 'Disponible.' });
    await promesa;
  });

  it.each([
    'http://api.example.invalid',
    'https://api.example.invalid/ruta',
    'https://persona:clave@api.example.invalid',
  ])('rechaza un origen inválido: %s', async (origen) => {
    TestBed.overrideProvider(API_ORIGIN, { useValue: origen });
    await expect(
      firstValueFrom(TestBed.inject(ApiClient).request('GET', '/me', authMensajeRespuestaSchema)),
    ).rejects.toThrow('HTTPS');
  });

  it.each([
    [401, 'NO_AUTENTICADO'],
    [403, 'SIN_PERMISO'],
    [409, 'VERSION_CONFLICT'],
    [426, 'ACTUALIZAR_APP'],
  ] as const)('traduce Problem Details %s sin perder su código', async (status, code) => {
    const promesa = firstValueFrom(
      TestBed.inject(ApiClient).request('GET', '/me', authMensajeRespuestaSchema),
    );
    const comprobacion = expect(promesa).rejects.toMatchObject({
      status,
      code,
      message: 'Mensaje seguro del API.',
    });
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/me')
      .flush(
        { type: 'about:blank', title: 'Error', status, code, detail: 'Mensaje seguro del API.' },
        { status, statusText: 'Error' },
      );
    await comprobacion;
  });

  it('conserva los datos de un límite para resolverlo en la pantalla', async () => {
    expect(
      await normalizarErrorApi(
        new HttpErrorResponse({
          status: 403,
          error: {
            type: 'about:blank',
            title: 'Límite',
            status: 403,
            code: 'LIMITE_DEL_PLAN',
            detail: 'Se alcanzó el límite.',
            limite: 'clientes',
            usado: 30,
            maximo: 30,
          },
        }),
      ),
    ).toMatchObject({
      code: 'LIMITE_DEL_PLAN',
      limite: { limite: 'clientes', usado: 30, maximo: 30 },
    });
  });

  it.each([
    [401, 'HTML con datos privados'],
    [
      403,
      {
        type: 'about:blank',
        title: 'Error',
        status: 403,
        code: 'ACTUALIZAR_APP',
        detail: 'no-mostrar',
      },
    ],
    [
      409,
      {
        type: 'about:blank',
        title: 'Error',
        status: 401,
        code: 'NO_AUTENTICADO',
        detail: 'no-mostrar',
      },
    ],
    [
      500,
      {
        type: 'about:blank',
        title: 'Error',
        status: 500,
        code: 'ERROR_INTERNO',
        detail: 'no-mostrar',
      },
    ],
  ])('usa un mensaje seguro si la respuesta %s es inválida o interna', async (status, error) => {
    const resultado = await normalizarErrorApi(new HttpErrorResponse({ status, error }));
    expect(resultado).toBeInstanceOf(ApiError);
    expect(resultado.message).not.toMatch(/no-mostrar|datos privados/);
    expect(resultado).not.toHaveProperty('error');
  });

  it('distingue una falla de red y no modifica el estado de conexión del dispositivo', async () => {
    expect(await normalizarErrorApi(new HttpErrorResponse({ status: 0 }))).toMatchObject({
      status: 0,
      code: 'SIN_CONEXION',
    });
    expect((await normalizarErrorApi(new Error('no-mostrar'))).message).not.toContain('no-mostrar');
  });
});
