import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ES_NATIVO } from './refresh-store.js';
import { GoogleAuthNativoService } from './google-auth-nativo.service.js';
import {
  GOOGLE_CLIENT_ID,
  GoogleAuthPwaService,
  type GoogleIdTokenRespuesta,
  type GooglePromptNotificacion,
} from './google-auth.service.js';

describe('GoogleAuthPwaService', () => {
  const clienteIdValido = '123456789-google.apps.googleusercontent.com';

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    delete (globalThis as { google?: unknown }).google;
  });

  describe('delegación nativa con ES_NATIVO', () => {
    it('delega disponible() e iniciar() a GoogleAuthNativoService en modo nativo', async () => {
      const nativoMock = {
        disponible: vi.fn(() => true),
        iniciar: vi.fn(async () => ({ id_token: 'token_nativo_mock' })),
      };

      TestBed.configureTestingModule({
        providers: [
          GoogleAuthPwaService,
          { provide: ES_NATIVO, useValue: true },
          { provide: GoogleAuthNativoService, useValue: nativoMock },
          { provide: GOOGLE_CLIENT_ID, useValue: clienteIdValido },
        ],
      });

      const servicio = TestBed.inject(GoogleAuthPwaService);
      expect(servicio.disponible()).toBe(true);
      expect(nativoMock.disponible).toHaveBeenCalledOnce();

      const resultado = await servicio.iniciar();
      expect(resultado).toEqual({ id_token: 'token_nativo_mock' });
      expect(nativoMock.iniciar).toHaveBeenCalledOnce();
    });
  });

  it('no está disponible si el client_id está vacío o es muy corto', () => {
    TestBed.configureTestingModule({
      providers: [GoogleAuthPwaService, { provide: GOOGLE_CLIENT_ID, useValue: '' }],
    });
    const servicio = TestBed.inject(GoogleAuthPwaService);
    expect(servicio.disponible()).toBe(false);
  });

  it('está disponible cuando el client_id es válido', () => {
    TestBed.configureTestingModule({
      providers: [GoogleAuthPwaService, { provide: GOOGLE_CLIENT_ID, useValue: clienteIdValido }],
    });
    const servicio = TestBed.inject(GoogleAuthPwaService);
    expect(servicio.disponible()).toBe(true);
    expect(servicio.clienteId()).toBe(clienteIdValido);
  });

  it('rechaza con 403 SIN_PERMISO si se intenta iniciar cuando no está configurado', async () => {
    TestBed.configureTestingModule({
      providers: [GoogleAuthPwaService, { provide: GOOGLE_CLIENT_ID, useValue: '' }],
    });
    const servicio = TestBed.inject(GoogleAuthPwaService);
    await expect(servicio.iniciar()).rejects.toMatchObject({
      status: 403,
      code: 'SIN_PERMISO',
    });
  });

  it('rechaza con SIN_CONEXION si la API global de Google no está disponible', async () => {
    TestBed.configureTestingModule({
      providers: [GoogleAuthPwaService, { provide: GOOGLE_CLIENT_ID, useValue: clienteIdValido }],
    });
    const servicio = TestBed.inject(GoogleAuthPwaService);
    delete (globalThis as { google?: unknown }).google;

    await expect(servicio.iniciar()).rejects.toMatchObject({
      status: 0,
      code: 'SIN_CONEXION',
    });
  });

  it('inicializa y resuelve con el id_token cuando la respuesta es exitosa', async () => {
    let callbackRegistrado: ((r: GoogleIdTokenRespuesta) => void) | undefined;
    const initializeMock = vi.fn((opciones: { callback: (r: GoogleIdTokenRespuesta) => void }) => {
      callbackRegistrado = opciones.callback;
    });
    const promptMock = vi.fn();

    (globalThis as { google?: unknown }).google = {
      accounts: {
        id: {
          initialize: initializeMock,
          prompt: promptMock,
          cancel: vi.fn(),
        },
      },
    };

    TestBed.configureTestingModule({
      providers: [GoogleAuthPwaService, { provide: GOOGLE_CLIENT_ID, useValue: clienteIdValido }],
    });
    const servicio = TestBed.inject(GoogleAuthPwaService);

    const promesa = servicio.iniciar();
    expect(initializeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: clienteIdValido,
        auto_select: false,
        cancel_on_tap_outside: true,
      }),
    );
    expect(promptMock).toHaveBeenCalledOnce();

    callbackRegistrado?.({ credential: 'token_google_jwt_valido' });
    const resultado = await promesa;
    expect(resultado).toEqual({ id_token: 'token_google_jwt_valido' });
  });

  it('rechaza cuando el usuario cancela o cierra la ventana de selección', async () => {
    let promptCallback: ((n: GooglePromptNotificacion) => void) | undefined;
    (globalThis as { google?: unknown }).google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          prompt: vi.fn((cb) => {
            promptCallback = cb;
          }),
          cancel: vi.fn(),
        },
      },
    };

    TestBed.configureTestingModule({
      providers: [GoogleAuthPwaService, { provide: GOOGLE_CLIENT_ID, useValue: clienteIdValido }],
    });
    const servicio = TestBed.inject(GoogleAuthPwaService);

    const promesa = servicio.iniciar();
    const notificacionMock: GooglePromptNotificacion = {
      isNotDisplayed: () => false,
      isSkippedMoment: () => false,
      isDismissedMoment: () => true,
      getNotDisplayedReason: () => '',
      getSkippedReason: () => '',
      getDismissedReason: () => 'tap_outside',
    };
    promptCallback?.(notificacionMock);

    await expect(promesa).rejects.toMatchObject({
      status: 401,
      code: 'NO_AUTENTICADO',
      message: 'Inicio de sesión cancelado.',
    });
  });
});
