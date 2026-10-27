import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import {
  CARGAR_PUSH_NATIVO,
  PushNativoService,
  type PuertoPushNativo,
} from './push-nativo.service.js';
import { ES_NATIVO } from './refresh-store.js';
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const token = 'fcm-sintetico-de-prueba-1234567890';

it('una cancelación de otra vista no retira el intento vigente', async () => {
  const p = preparar();
  const intento = p.servicio.solicitar();
  await vi.waitFor(() => expect(p.puerto.registrar).toHaveBeenCalledOnce());
  p.servicio.cancelarSolicitud(Promise.resolve('otro-intento'));
  p.recibir();
  await expect(intento).resolves.toBe(token);
  expect(p.puerto.retirar).not.toHaveBeenCalled();
});

it('un contexto retirado antes del token impide adoptar la respuesta del SDK', async () => {
  const p = preparar();
  let vigente = true;
  const intento = p.servicio.solicitar(() => vigente);
  const rechazo = expect(intento).rejects.toThrow('No se pudieron activar');
  await vi.waitFor(() => expect(p.puerto.registrar).toHaveBeenCalledOnce());
  vigente = false;
  p.recibir();
  await rechazo;
});
function preparar(permiso: NotificationPermission = 'granted') {
  let recibir: (token: string) => void = () => {},
    fallar: () => void = () => {};
  const quitar = vi.fn(async () => {});
  const puerto = {
    permiso: vi.fn(async () => permiso),
    solicitarPermiso: vi.fn(async () => permiso),
    registrar: vi.fn(async () => {}),
    retirar: vi.fn(async () => {}),
    alToken: vi.fn(async (callback: typeof recibir) => {
      recibir = callback;
      return { remove: quitar };
    }),
    alError: vi.fn(async (callback: typeof fallar) => {
      fallar = callback;
      return { remove: quitar };
    }),
    alAccion: vi.fn(async () => ({ remove: quitar })),
  } satisfies PuertoPushNativo;
  const cargar = vi.fn(async () => puerto);
  TestBed.configureTestingModule({
    providers: [{ provide: CARGAR_PUSH_NATIVO, useValue: cargar }],
  });
  return {
    servicio: TestBed.inject(PushNativoService),
    puerto,
    cargar,
    quitar,
    recibir: (valor = token) => recibir(valor),
    fallar: () => fallar(),
  };
}

it('consultar no pide permiso ni registra; activar deduplica, valida el token y retira listeners', async () => {
  const p = preparar();
  expect(await p.servicio.permiso()).toBe('granted');
  expect(p.puerto.solicitarPermiso).not.toHaveBeenCalled();
  expect(p.puerto.registrar).not.toHaveBeenCalled();
  const intento = p.servicio.solicitar();
  expect(p.servicio.solicitar()).toBe(intento);
  await vi.waitFor(() => expect(p.puerto.registrar).toHaveBeenCalledOnce());
  p.recibir();
  await expect(intento).resolves.toBe(token);
  expect(p.quitar).toHaveBeenCalledTimes(2);
  TestBed.resetTestingModule();
  expect(p.puerto.retirar).not.toHaveBeenCalled();
});

it('permiso denegado no registra ni deja listeners', async () => {
  const p = preparar('denied');
  await expect(p.servicio.solicitar()).rejects.toThrow('bloqueó');
  expect(p.puerto.registrar).not.toHaveBeenCalled();
  expect(p.puerto.alToken).not.toHaveBeenCalled();
});

it('descarta un token retenido antes de iniciar el registro de este intento', async () => {
  const p = preparar();
  const escuchar = p.puerto.alToken.getMockImplementation()!;
  p.puerto.alToken.mockImplementation(async (callback) => {
    callback('token-anterior-sintetico-1234567890');
    return escuchar(callback);
  });
  const intento = p.servicio.solicitar();
  await vi.waitFor(() => expect(p.puerto.registrar).toHaveBeenCalledOnce());
  p.recibir();
  await expect(intento).resolves.toBe(token);
});

it('error de registro y token inválido se rechazan sin exponer información del SDK', async () => {
  const p = preparar();
  const a = p.servicio.solicitar();
  await vi.waitFor(() => expect(p.puerto.registrar).toHaveBeenCalledOnce());
  p.fallar();
  await expect(a).rejects.toThrow('No se pudieron activar');
  const b = p.servicio.solicitar();
  await vi.waitFor(() => expect(p.puerto.registrar).toHaveBeenCalledTimes(2));
  p.recibir('invalido');
  await expect(b).rejects.toThrow('No se pudieron activar');
});

it('retirar mientras está abierto el permiso descarta su respuesta tardía', async () => {
  const p = preparar();
  let resolver: (permiso: NotificationPermission) => void = () => {};
  p.puerto.solicitarPermiso.mockImplementation(
    () =>
      new Promise((r) => {
        resolver = r;
      }),
  );
  const intento = p.servicio.solicitar();
  const rechazo = expect(intento).rejects.toThrow('canceló');
  await vi.waitFor(() => expect(p.puerto.solicitarPermiso).toHaveBeenCalledOnce());
  await p.servicio.retirar();
  await rechazo;
  resolver('granted');
  await Promise.resolve();
  expect(p.puerto.registrar).not.toHaveBeenCalled();
  expect(p.puerto.retirar).toHaveBeenCalledOnce();
});

it('registro sin respuesta agota diez segundos y limpia todos sus listeners', async () => {
  vi.useFakeTimers();
  const p = preparar();
  const intento = p.servicio.solicitar();
  const rechazo = expect(intento).rejects.toThrow('No se pudieron activar');
  await vi.advanceTimersByTimeAsync(10001);
  await rechazo;
  expect(p.quitar).toHaveBeenCalledTimes(2);
});

it('sin configuración no carga el SDK; la fábrica configurada devuelve un puerto plano', async () => {
  expect(TestBed.inject(CARGAR_PUSH_NATIVO)).toBeNull();
  expect(TestBed.inject(PushNativoService).soportado).toBe(false);
  TestBed.resetTestingModule();
  vi.stubGlobal('NUCLEO_CONFIG', { fcm: true });
  TestBed.configureTestingModule({ providers: [{ provide: ES_NATIVO, useValue: true }] });
  const puerto = await TestBed.inject(CARGAR_PUSH_NATIVO)!();
  expect('then' in puerto).toBe(false);
  expect(typeof puerto.registrar).toBe('function');
});
