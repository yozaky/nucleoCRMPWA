import {
  HttpClient,
  HttpEventType,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';
import { API_ORIGIN } from './api-context.js';
import { sessionInterceptor } from './session.interceptor.js';
import { SessionService } from './session.service.js';
import { UsoDatosService } from './uso-datos.service.js';
import { usoSyncInterceptor } from './uso-sync.interceptor.js';

function preparar(origen = '', auth = false) {
  const registrarEnvio = vi.fn<(bytes: number) => Promise<void>>(async () => {});
  const sesion = {
    contextoActual: () => 1,
    restaurar: async () => {},
    tokenActual: () => 'token-sintetico',
    estado: () => 'activa',
    fallo: () => null,
    requiereRenovacion: () => false,
    renovar: vi.fn(async () => 'token-renovado-sintetico'),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(
        withInterceptors(auth ? [sessionInterceptor, usoSyncInterceptor] : [usoSyncInterceptor]),
      ),
      provideHttpClientTesting(),
      { provide: API_ORIGIN, useValue: origen },
      { provide: UsoDatosService, useValue: { registrarEnvio } },
      { provide: SessionService, useValue: sesion },
      { provide: Router, useValue: { navigateByUrl: vi.fn() } },
    ],
  });
  return {
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
    registrarEnvio,
    sesion,
  };
}

afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

it('mide el JSON serializado en UTF-8 una vez por envío sin sumar eventos de respuesta', async () => {
  const { http, backend, registrarEnvio } = preparar();
  const cuerpo = { operaciones: [{ nombre: 'José Muñoz', descripcion: 'línea\nsintética' }] };
  const observable = http.post('/api/v1/sync/push', cuerpo);
  expect(registrarEnvio).not.toHaveBeenCalled();
  const promesa = firstValueFrom(observable);
  const req = backend.expectOne('/api/v1/sync/push');
  req.event({ type: HttpEventType.Sent });
  req.event({ type: HttpEventType.DownloadProgress, loaded: 120, total: 200 });
  req.flush({ resultados: [], relleno: 'respuesta sintética' });
  await promesa;
  const bytes = new TextEncoder().encode(JSON.stringify(cuerpo)).byteLength;
  expect(bytes).toBeGreaterThan(JSON.stringify(cuerpo).length);
  expect(registrarEnvio).toHaveBeenCalledExactlyOnceWith(bytes);
});

it.each([
  ['GET', '/api/v1/sync/pull'],
  ['POST', '/api/v1/auth/login'],
  ['POST', '/api/v1/sync/push/ajeno'],
  ['POST', 'https://ajeno.invalid/api/v1/sync/push'],
])('no mide otro tráfico %s %s', async (method, url) => {
  const { http, backend, registrarEnvio } = preparar();
  const promesa = firstValueFrom(http.request(method, url, { body: { dato: 'sintético' } }));
  backend.expectOne(url).flush({});
  await promesa;
  expect(registrarEnvio).not.toHaveBeenCalled();
});

it('acepta el origen HTTPS nativo configurado y omite cuerpos no textuales', async () => {
  const origen = 'https://nucleo.example.invalid';
  const { http, backend, registrarEnvio } = preparar(origen);
  const url = `${origen}/api/v1/sync/push`;
  let promesa = firstValueFrom(http.post(url, { operaciones: [] }));
  backend.expectOne(url).flush({});
  await promesa;
  expect(registrarEnvio).toHaveBeenCalledExactlyOnceWith(18);
  registrarEnvio.mockClear();
  promesa = firstValueFrom(http.post(url, null));
  backend.expectOne(url).flush({});
  await promesa;
  expect(registrarEnvio).not.toHaveBeenCalled();
});

it('cuenta ambos intentos tras un 401 renovable y conserva cuerpo y cabeceras', async () => {
  const { http, backend, registrarEnvio, sesion } = preparar('', true);
  const cuerpo = { operaciones: [] };
  const promesa = firstValueFrom(
    http.post('/api/v1/sync/push', cuerpo, { headers: { 'Idempotency-Key': 'id-sintetico' } }),
  );
  const primero = await vi.waitFor(() => backend.expectOne('/api/v1/sync/push'));
  primero.flush({}, { status: 401, statusText: 'No autenticado' });
  const segundo = await vi.waitFor(() => backend.expectOne('/api/v1/sync/push'));
  expect(segundo.request.headers.get('Authorization')).toBe('Bearer token-renovado-sintetico');
  expect(segundo.request.headers.get('Idempotency-Key')).toBe('id-sintetico');
  expect(segundo.request.body).toEqual(cuerpo);
  segundo.flush({ resultados: [] });
  await promesa;
  expect(sesion.renovar).toHaveBeenCalledExactlyOnceWith('token-sintetico');
  expect(registrarEnvio.mock.calls).toEqual([[18], [18]]);
});

it.each(['sincrono', 'asincrono'])(
  'una falla de medición %s no altera la respuesta',
  async (modo) => {
    const { http, backend, registrarEnvio } = preparar();
    registrarEnvio.mockImplementation(() => {
      if (modo === 'sincrono') throw new Error('Falla sintética');
      return Promise.reject(new Error('Falla sintética'));
    });
    const promesa = firstValueFrom(http.post('/api/v1/sync/push', { operaciones: [] }));
    backend.expectOne('/api/v1/sync/push').flush({ resultados: [] });
    expect(await promesa).toEqual({ resultados: [] });
  },
);

it('conserva el intento enviado si la respuesta falla o se cancela', async () => {
  const { http, backend, registrarEnvio } = preparar();
  const promesa = firstValueFrom(http.post('/api/v1/sync/push', { operaciones: [] }));
  const rechazado = expect(promesa).rejects.toMatchObject({ status: 503 });
  backend.expectOne('/api/v1/sync/push').flush({}, { status: 503, statusText: 'No disponible' });
  await rechazado;
  const suscripcion = http.post('/api/v1/sync/push', { operaciones: [] }).subscribe();
  const cancelada = backend.expectOne('/api/v1/sync/push');
  suscripcion.unsubscribe();
  expect(cancelada.cancelled).toBe(true);
  expect(registrarEnvio.mock.calls).toEqual([[18], [18]]);
});
