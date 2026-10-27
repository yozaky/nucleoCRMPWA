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
import { PUSH_WEB, PushPreferenciasService } from './push-preferencias.service.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  TestBed.resetTestingModule();
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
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
  } = { webpush_disponible: true, clave_publica: 'B' + 'a'.repeat(86), fcm_disponible: false };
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
    return of({ activa: metodo === 'POST', tipo: metodo === 'POST' ? 'webpush' : null });
  });
  TestBed.configureTestingModule({
    providers: [
      PushPreferenciasService,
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
    fallar: () => (fallo = true),
  };
}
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
