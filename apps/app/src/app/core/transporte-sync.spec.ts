import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, type OperacionPush } from 'shared';
import { APP_VERSION, ERROR_SILENCIOSO, PETICION_PUBLICA } from './api-context.js';
import { errorApiInterceptor, versionInterceptor } from './api.interceptors.js';
import { AvisosService } from './avisos.service.js';
import { ESPERA_SYNC_MS, TransporteHttpSync } from './transporte-sync.js';

function configurar(esperaMs = 45_000) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorApiInterceptor, versionInterceptor])),
      provideHttpClientTesting(),
      { provide: APP_VERSION, useValue: '0.1.0' },
      { provide: ESPERA_SYNC_MS, useValue: esperaMs },
    ],
  });
}
beforeEach(() => configurar());
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
});

it('pull usa el mismo origen, cursor opaco y versión, con contexto privado y error silencioso', async () => {
  const respuesta = TestBed.inject(TransporteHttpSync).pull('cursor.con-firma');
  const req = await vi.waitFor(() =>
    TestBed.inject(HttpTestingController).expectOne('/api/v1/sync/pull?cursor=cursor.con-firma'),
  );
  expect(req.request.method).toBe('GET');
  expect(req.request.headers.get('X-App-Version')).toBe('0.1.0');
  expect(req.request.context.get(PETICION_PUBLICA)).toBe(false);
  expect(req.request.context.get(ERROR_SILENCIOSO)).toBe(true);
  const pagina = { cambios: [], cursor: 'siguiente-checkpoint', siguiente_cursor: null };
  req.flush(pagina);
  expect(await respuesta).toEqual(pagina);
});

it('lee la estimación de la cabecera y conserva el contrato JSON de la descarga', async () => {
  const avance = vi.fn();
  const respuesta = TestBed.inject(TransporteHttpSync).pull('cursor');
  const req = await vi.waitFor(() =>
    TestBed.inject(HttpTestingController).expectOne('/api/v1/sync/pull?cursor=cursor'),
  );
  const pagina = { cambios: [], cursor: null, siguiente_cursor: 'continuacion' };
  req.flush(pagina, { headers: { 'X-Sync-Progreso': '0.250000' } });
  expect(await respuesta).toEqual(pagina);
  expect(avance).not.toHaveBeenCalled();

  const continuacion = TestBed.inject(TransporteHttpSync).pull('otro-cursor', avance);
  const segunda = await vi.waitFor(() =>
    TestBed.inject(HttpTestingController).expectOne('/api/v1/sync/pull?cursor=otro-cursor'),
  );
  segunda.flush(pagina, { headers: { 'X-Sync-Progreso': '0.500000' } });
  expect(await continuacion).toEqual(pagina);
  expect(avance).toHaveBeenCalledExactlyOnceWith(0.5);
});

it('bootstrap rechaza una respuesta fuera del contrato sin generar avisos repetidos', async () => {
  const respuesta = TestBed.inject(TransporteHttpSync).bootstrap(null);
  const comprobar = expect(respuesta).rejects.toMatchObject({
    status: 502,
    code: 'RESPUESTA_INVALIDA',
  });
  const req = await vi.waitFor(() =>
    TestBed.inject(HttpTestingController).expectOne('/api/v1/sync/bootstrap'),
  );
  req.flush({ cambios: [], cursor: 'final', siguiente_cursor: null });
  await comprobar;
  expect(TestBed.inject(AvisosService).lista()).toEqual([]);
});

it('push conserva op_id y entrada exacta y valida resultados antes de entregarlos al motor', async () => {
  const op: OperacionPush = {
    op_id: crearId(),
    tipo: 'cliente.crear',
    entidad: 'cliente',
    entidad_id: crearId(),
    base_version: null,
    datos: { tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' },
    creada_en: '2026-10-17T00:00:00Z',
  };
  const respuesta = TestBed.inject(TransporteHttpSync).push([op]);
  const req = await vi.waitFor(() =>
    TestBed.inject(HttpTestingController).expectOne('/api/v1/sync/push'),
  );
  expect(req.request.method).toBe('POST');
  expect(req.request.body).toEqual({ operaciones: [op] });
  const resultado = {
    op_id: op.op_id,
    entidad: op.entidad,
    entidad_id: op.entidad_id,
    estado: 'rechazada',
    code: 'SIN_PERMISO',
    detail: 'No tienes permiso para realizar esta operación.',
  };
  req.flush({ resultados: [resultado] });
  expect(await respuesta).toEqual({ resultados: [resultado] });
});

it('no envía lotes vacíos por HTTP', async () => {
  await expect(TestBed.inject(TransporteHttpSync).push([])).rejects.toThrow();
  expect(TestBed.inject(HttpTestingController).match('/api/v1/sync/push')).toEqual([]);
});

it('corta la espera y la trata como sin conexión cuando el servidor no contesta a tiempo', async () => {
  TestBed.resetTestingModule();
  configurar(25);
  const respuesta = TestBed.inject(TransporteHttpSync).pull('cursor.lento');
  // El manejador se adjunta antes de que el techo dispare, para no dejar el rechazo suelto.
  const comprobar = expect(respuesta).rejects.toMatchObject({ status: 0, code: 'SIN_CONEXION' });
  await vi.waitFor(() =>
    TestBed.inject(HttpTestingController).expectOne('/api/v1/sync/pull?cursor=cursor.lento'),
  );
  await comprobar;
});
