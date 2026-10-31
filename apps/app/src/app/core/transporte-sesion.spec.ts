import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PETICION_PUBLICA, ERROR_SILENCIOSO } from './api-context.js';
import { errorApiInterceptor, versionInterceptor } from './api.interceptors.js';
import { RefreshStore } from './refresh-store.js';
import { TransporteSesion } from './transporte-sesion.js';

const refresh = 'a'.repeat(43);
const respuesta = { access_token: 's'.repeat(120), token_type: 'Bearer', expires_in: 900 };
const entrada = { correo: 'persona@example.invalid', password: 'ClaveSintetica23' };
const esperar = (http: HttpTestingController, ruta: string) =>
  vi.waitFor(() => http.expectOne(ruta));
beforeAll(async () => {
  // La prueba verifica HTTP; carga el módulo antes de medir la espera de la petición.
  await import('shared');
});
function preparar(nativo = false) {
  const store = {
    nativo,
    leer: vi.fn(async (): Promise<string | null> => refresh),
    guardar: vi.fn(async () => {}),
    borrar: vi.fn(async () => {}),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorApiInterceptor, versionInterceptor])),
      provideHttpClientTesting(),
      { provide: RefreshStore, useValue: store },
    ],
  });
  return {
    store,
    transporte: TestBed.inject(TransporteSesion),
    http: TestBed.inject(HttpTestingController),
  };
}
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

describe('transporte de sesión', () => {
  it('borra la credencial nativa revocada sin hacer otra petición', async () => {
    const { transporte, store } = preparar(true);
    await transporte.olvidar();
    expect(store.borrar).toHaveBeenCalledOnce();
  });
  it.each(['iniciar', 'renovar'] as const)(
    'web: %s usa cookie, cuerpo sin refresh y contexto público silencioso',
    async (operacion) => {
      const { transporte, http, store } = preparar();
      const promesa = operacion === 'iniciar' ? transporte.iniciar(entrada) : transporte.renovar();
      const req = await esperar(
        http,
        `/api/v1/auth/${operacion === 'iniciar' ? 'login' : 'refresh'}`,
      );
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.body).not.toHaveProperty('refresh_token');
      expect(req.request.headers.has('X-Client')).toBe(false);
      expect(req.request.context.get(PETICION_PUBLICA)).toBe(true);
      expect(req.request.context.get(ERROR_SILENCIOSO)).toBe(true);
      req.flush(respuesta);
      expect(await promesa).toEqual({ access_token: respuesta.access_token, expires_in: 900 });
      expect(store.leer).not.toHaveBeenCalled();
      expect(store.guardar).not.toHaveBeenCalled();
    },
  );
  it('web: iniciarConGoogle envía id_token a /auth/google y recibe el token', async () => {
    const { transporte, http, store } = preparar();
    const tokenGoogle = 't'.repeat(120);
    const promesa = transporte.iniciarConGoogle({ id_token: tokenGoogle });
    const req = await esperar(http, '/api/v1/auth/google');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ id_token: tokenGoogle });
    expect(req.request.context.get(PETICION_PUBLICA)).toBe(true);
    expect(req.request.context.get(ERROR_SILENCIOSO)).toBe(true);
    req.flush(respuesta);
    expect(await promesa).toEqual({ access_token: respuesta.access_token, expires_in: 900 });
    expect(store.leer).not.toHaveBeenCalled();
  });
  it('nativo: iniciarConGoogle envía credenciales a /auth/google con X-Client: native y guarda refresh en store', async () => {
    const { transporte, http, store } = preparar(true);
    const tokenGoogle = 't'.repeat(120);
    const promesa = transporte.iniciarConGoogle({ id_token: tokenGoogle });
    const req = await esperar(http, '/api/v1/auth/google');
    expect(req.request.withCredentials).toBe(false);
    expect(req.request.headers.get('X-Client')).toBe('native');
    expect(req.request.body).toEqual({ id_token: tokenGoogle });
    expect(req.request.context.get(PETICION_PUBLICA)).toBe(true);
    expect(req.request.context.get(ERROR_SILENCIOSO)).toBe(true);
    const nuevo = 'c'.repeat(43);
    req.flush({ ...respuesta, refresh_token: nuevo });
    expect(await promesa).not.toHaveProperty('refresh_token');
    expect(store.guardar).toHaveBeenCalledExactlyOnceWith(nuevo);
  });
  it('nativo: rota el refresh en el cuerpo y guarda el nuevo antes de entregar el acceso', async () => {
    const { transporte, http, store } = preparar(true);
    const promesa = transporte.renovar();
    const req = await esperar(http, '/api/v1/auth/refresh');
    expect(req.request.withCredentials).toBe(false);
    expect(req.request.headers.get('X-Client')).toBe('native');
    expect(req.request.body).toEqual({ refresh_token: refresh });
    const nuevo = 'b'.repeat(43);
    req.flush({ ...respuesta, refresh_token: nuevo });
    expect(await promesa).not.toHaveProperty('refresh_token');
    expect(store.guardar).toHaveBeenCalledExactlyOnceWith(nuevo);
  });
  it.each([false, true])(
    'rechaza el transporte incorrecto en respuesta, nativo=%s',
    async (nativo) => {
      const { transporte, http } = preparar(nativo);
      const promesa = transporte.iniciar(entrada);
      const comprobar = expect(promesa).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
      (await esperar(http, '/api/v1/auth/login')).flush(
        nativo ? respuesta : { ...respuesta, refresh_token: refresh },
      );
      await comprobar;
    },
  );
  it('no envía una renovación nativa sin refresh guardado', async () => {
    const { transporte, store, http } = preparar(true);
    store.leer.mockResolvedValue(null);
    await expect(transporte.renovar()).rejects.toMatchObject({ status: 401 });
    http.expectNone('/api/v1/auth/refresh');
  });
  it('descarta el refresh anterior si guardar el rotado falla', async () => {
    const { transporte, store, http } = preparar(true);
    store.guardar.mockRejectedValue(new Error('falló almacén'));
    const promesa = transporte.renovar();
    const comprobar = expect(promesa).rejects.toBeDefined();
    (await esperar(http, '/api/v1/auth/refresh')).flush({
      ...respuesta,
      refresh_token: 'b'.repeat(43),
    });
    await comprobar;
    expect(store.borrar).toHaveBeenCalled();
  });
  it.each([401, 500, 0])(
    'descarta refresh nativo tras respuesta ambigua o revocación %s sin reintentar',
    async (status) => {
      const { transporte, store, http } = preparar(true);
      const promesa = transporte.renovar();
      const comprobar = expect(promesa).rejects.toBeDefined();
      const req = await esperar(http, '/api/v1/auth/refresh');
      if (status === 0) req.error(new ProgressEvent('error'));
      else req.flush({}, { status, statusText: 'Error' });
      await comprobar;
      expect(store.borrar).toHaveBeenCalledOnce();
      http.expectNone('/api/v1/auth/refresh');
    },
  );
  it.each([false, true])(
    'cierra sesión mediante refresh y borra la credencial incluso si falla; todas=%s',
    async (todas) => {
      const { transporte, store, http } = preparar(true);
      const promesa = transporte.cerrar(todas);
      const comprobar = expect(promesa).rejects.toMatchObject({ status: 403 });
      const req = await esperar(http, `/api/v1/auth/${todas ? 'logout-todos' : 'logout'}`);
      expect(req.request.body).toEqual({ refresh_token: refresh });
      req.flush({}, { status: 403, statusText: 'Forbidden' });
      await comprobar;
      expect(store.borrar).toHaveBeenCalledOnce();
    },
  );
});
