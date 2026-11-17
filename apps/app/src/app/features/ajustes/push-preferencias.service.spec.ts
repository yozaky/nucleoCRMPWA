import { TestBed } from '@angular/core/testing';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { of, throwError, type Observable } from 'rxjs';
import { crearId } from 'shared';
import { BaseLocal } from '../../data/base-local.js';
import { DatosSesion } from '../../data/datos-sesion.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import {
  CLAVE_NOTIFICACIONES_AUTO,
  MENSAJE_AVISOS_NO_ACTIVADOS,
  PUSH_WEB,
  PushPreferenciasService,
} from './push-preferencias.service.js';
import { ES_NATIVO } from '../../core/refresh-store.js';
import { PushNativoService } from '../../core/push-nativo.service.js';
import { AvisosService } from '../../core/avisos.service.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  TestBed.resetTestingModule();
  for (const b of bases.splice(0)) await b.delete();
  try {
    globalThis.localStorage.removeItem(CLAVE_NOTIFICACIONES_AUTO);
  } catch {
    /* no-op */
  }
});
async function preparar(nativo = false) {
  const acceso = crearAccesoDiseno(),
    sesion = acceso.sesion();
  if (!sesion) throw new Error('Falta cuenta sintética.');
  const base = new BaseLocal('push-' + crearId(), { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const datos = new DatosSesion(base);
  await datos.preparar(sesion.perfil, sesion.suscripcion);
  const configuracion: {
    webpush_disponible: boolean;
    clave_publica: string | null;
    fcm_disponible: boolean;
  } = { webpush_disponible: true, clave_publica: 'B' + 'a'.repeat(86), fcm_disponible: nativo };
  const android = {
    soportado: true,
    permiso: vi.fn<() => Promise<NotificationPermission>>(async () => 'granted'),
    solicitar: vi.fn<() => Promise<string>>(async () => 'fcm-sintetico-de-prueba-1234567890'),
    retirar: vi.fn(async () => {}),
    cancelarSolicitud: vi.fn(),
  };
  const sub = {
    endpoint: 'https://fcm.googleapis.com/sintetico',
    toJSON: () => ({ keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'a'.repeat(22) } }),
  } as unknown as PushSubscription;
  const web = {
    soportado: true,
    permiso: vi.fn<() => NotificationPermission>(() => 'default'),
    actual: vi.fn(async () => null as PushSubscription | null),
    solicitar: vi.fn<(clave: string) => Promise<PushSubscription>>(async () => sub),
    retirar: vi.fn(async () => undefined),
  };
  let fallo = false;
  const request = vi.fn<
    (metodo: string, ruta: string, esquema: unknown, opciones?: unknown) => Observable<unknown>
  >((metodo, ruta) => {
    if (ruta === '/push/configuracion') return of(configuracion);
    if (fallo) return throwError(() => new Error('Falla sintética'));
    if (ruta === '/dispositivos') return of({});
    return of({
      activa: metodo === 'POST',
      tipo: metodo === 'POST' ? (nativo ? 'fcm' : 'webpush') : null,
    });
  });
  TestBed.configureTestingModule({
    providers: [
      PushPreferenciasService,
      { provide: ES_NATIVO, useValue: nativo },
      { provide: PushNativoService, useValue: android },
      { provide: AccesoService, useValue: acceso },
      { provide: ApiClient, useValue: { request } },
      { provide: RedService, useValue: { enLinea: () => true } },
      { provide: DatosDispositivoService, useValue: { abrir: async () => datos } },
      { provide: PUSH_WEB, useValue: web },
    ],
  });
  return {
    servicio: TestBed.inject(PushPreferenciasService),
    acceso,
    base,
    datos,
    configuracion,
    web,
    request,
    sub,
    android,
    fallar: () => (fallo = true),
  };
}

it('Android registra FCM solo tras activar y guarda únicamente el identificador del dispositivo', async () => {
  const p = await preparar(true);
  await p.servicio.cargar();
  expect(p.android.solicitar).not.toHaveBeenCalled();
  expect(p.web.actual).not.toHaveBeenCalled();
  await p.servicio.activar();
  expect(p.servicio.activa()).toBe(true);
  expect(p.request).toHaveBeenCalledWith(
    'POST',
    '/dispositivos',
    expect.anything(),
    expect.objectContaining({ body: expect.objectContaining({ plataforma: 'android' }) }),
  );
  expect(p.request).toHaveBeenCalledWith(
    'POST',
    expect.stringMatching(/\/push$/),
    expect.anything(),
    expect.objectContaining({ body: { tipo: 'fcm', token: 'fcm-sintetico-de-prueba-1234567890' } }),
  );
  expect(JSON.stringify(await p.base.meta.toArray())).not.toContain('fcm-sintetico');
  await p.servicio.desactivar();
  expect(p.android.retirar).toHaveBeenCalledOnce();
  expect(p.web.retirar).not.toHaveBeenCalled();
});

it('Android sin FCM disponible o con permiso denegado no pide activar ni usa Web Push', async () => {
  const p = await preparar(true);
  p.configuracion.fcm_disponible = false;
  await p.servicio.cargar();
  expect(p.servicio.disponible()).toBe(false);
  p.configuracion.fcm_disponible = true;
  p.android.permiso.mockResolvedValue('denied');
  await p.servicio.cargar();
  await p.servicio.activar();
  expect(p.servicio.bloqueada()).toBe(true);
  expect(p.android.solicitar).not.toHaveBeenCalled();
  expect(p.web.solicitar).not.toHaveBeenCalled();
});

it('un token Android que llega tras cambiar de cuenta no se registra ni retira el nuevo', async () => {
  const p = await preparar(true);
  await p.servicio.cargar();
  let resolver: (token: string) => void = () => {};
  p.android.solicitar.mockImplementation(
    () =>
      new Promise((r) => {
        resolver = r;
      }),
  );
  const intento = p.servicio.activar();
  p.acceso.limpiar();
  p.servicio.cancelar();
  resolver('fcm-sintetico-de-prueba-1234567890');
  await intento;
  expect(p.request.mock.calls.some((c) => c[0] === 'POST')).toBe(false);
  expect(p.android.cancelarSolicitud).toHaveBeenCalledOnce();
  expect(p.android.retirar).not.toHaveBeenCalled();
});
it('comprobar estado no pide permiso ni registra un dispositivo', async () => {
  const p = await preparar();
  await p.servicio.cargar();
  expect(p.web.solicitar).not.toHaveBeenCalled();
  expect(p.request.mock.calls.map((c) => c[1])).toEqual(['/push/configuracion']);
  expect(await p.base.meta.get('push:dispositivo')).toBeUndefined();
});
it('solo una activación explícita solicita y registra; desactivar retira ambos lados', async () => {
  const p = await preparar();
  await p.servicio.cargar();
  await p.servicio.activar();
  expect(p.web.solicitar).toHaveBeenCalledTimes(1);
  expect(p.servicio.activa()).toBe(true);
  const id = (await p.base.meta.get('push:dispositivo'))?.valor;
  expect(id).toBeTruthy();
  expect(p.request).toHaveBeenCalledWith(
    'POST',
    `/dispositivos/${id}/push`,
    expect.anything(),
    expect.objectContaining({ body: expect.objectContaining({ tipo: 'webpush' }) }),
  );
  await p.servicio.desactivar();
  expect(p.servicio.activa()).toBe(false);
  expect(p.web.retirar).toHaveBeenCalledTimes(1);
});
it('sin configuración o con permiso bloqueado no solicita suscripción', async () => {
  const p = await preparar();
  p.configuracion.webpush_disponible = false;
  p.configuracion.clave_publica = null;
  await p.servicio.cargar();
  await p.servicio.activar();
  expect(p.web.solicitar).not.toHaveBeenCalled();
  p.configuracion.webpush_disponible = true;
  p.configuracion.clave_publica = 'B' + 'a'.repeat(86);
  p.web.permiso.mockReturnValue('denied');
  await p.servicio.cargar();
  await p.servicio.activar();
  expect(p.servicio.bloqueada()).toBe(true);
  expect(p.web.solicitar).not.toHaveBeenCalled();
});
it('una respuesta anterior al cambio de cuenta no registra ni retira la suscripción nueva', async () => {
  const p = await preparar();
  await p.servicio.cargar();
  let resolver: (s: PushSubscription) => void = () => undefined;
  p.web.solicitar.mockImplementation(() => new Promise((r) => (resolver = r)));
  const intento = p.servicio.activar();
  p.acceso.limpiar();
  p.servicio.cancelar();
  resolver(p.sub);
  await intento;
  expect(p.request.mock.calls.some((c) => c[0] === 'POST')).toBe(false);
  expect(p.web.retirar).not.toHaveBeenCalled();
  expect(await p.base.meta.get('push:dispositivo')).toBeUndefined();
});
it('un alta fallida retira la suscripción del navegador y permite reintentar', async () => {
  const p = await preparar();
  await p.servicio.cargar();
  p.fallar();
  await p.servicio.activar();
  expect(p.servicio.activa()).toBe(false);
  expect(p.servicio.error()).toContain('No se pudieron activar');
  expect(p.web.retirar).toHaveBeenCalledTimes(1);
  expect(p.servicio.cargando()).toBe(false);
});

it('comprobarYActivarAutomatico activa avisos en la primera invocación', async () => {
  const p = await preparar();
  const avisos = { mostrarMensaje: vi.fn() } as unknown as AvisosService;
  await p.servicio.comprobarYActivarAutomatico(avisos);
  expect(p.servicio.activa()).toBe(true);
  expect(avisos.mostrarMensaje).toHaveBeenCalledWith('Avisos del dispositivo activados.');
  expect(globalThis.localStorage.getItem(CLAVE_NOTIFICACIONES_AUTO)).toBe('1');
});

it('comprobarYActivarAutomatico no repite si ya se intentó', async () => {
  const p = await preparar();
  globalThis.localStorage.setItem(CLAVE_NOTIFICACIONES_AUTO, '1');
  const avisos = { mostrarMensaje: vi.fn() } as unknown as AvisosService;
  await p.servicio.comprobarYActivarAutomatico(avisos);
  expect(avisos.mostrarMensaje).not.toHaveBeenCalled();
  expect(p.request).not.toHaveBeenCalled();
});

it('comprobarYActivarAutomatico muestra mensaje si no se pudo activar', async () => {
  const p = await preparar();
  p.web.permiso.mockReturnValue('denied');
  const avisos = { mostrarMensaje: vi.fn() } as unknown as AvisosService;
  await p.servicio.comprobarYActivarAutomatico(avisos);
  expect(avisos.mostrarMensaje).toHaveBeenCalledWith(MENSAJE_AVISOS_NO_ACTIVADOS, {
    duracionMs: 8000,
  });
});

it('probar envía aviso de prueba al servidor y muestra confirmación', async () => {
  const p = await preparar();
  const res = await p.servicio.probar();
  expect(res).toBe(true);
  expect(p.request).toHaveBeenCalledWith(
    'POST',
    '/notificaciones/probar',
    expect.anything(),
    expect.objectContaining({ silenciosa: true }),
  );
  expect(p.servicio.aviso()).toContain('Notificación de prueba');
});
