import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOOGLE_CLIENT_ID } from './google-auth.service.js';
import {
  CARGAR_GOOGLE_AUTH_NATIVO,
  GoogleAuthNativoService,
  type PuertoGoogleAuthNativo,
} from './google-auth-nativo.service.js';

const clienteIdPrueba = '1234567890-test.apps.googleusercontent.com';

describe('GoogleAuthNativoService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  function configurar(
    puerto: (() => Promise<PuertoGoogleAuthNativo>) | null,
    clientId = clienteIdPrueba,
  ) {
    TestBed.configureTestingModule({
      providers: [
        GoogleAuthNativoService,
        { provide: CARGAR_GOOGLE_AUTH_NATIVO, useValue: puerto },
        { provide: GOOGLE_CLIENT_ID, useValue: clientId },
      ],
    });
    return TestBed.inject(GoogleAuthNativoService);
  }

  it('solo está disponible con el puente nativo y un cliente configurado', () => {
    expect(configurar(null).disponible()).toBe(false);
    TestBed.resetTestingModule();
    expect(configurar(() => Promise.resolve({ iniciar: vi.fn() }), '').disponible()).toBe(false);
    TestBed.resetTestingModule();
    expect(configurar(() => Promise.resolve({ iniciar: vi.fn() })).disponible()).toBe(true);
  });

  it('pide el ID Token al puente nativo y entrega solo la credencial al transporte', async () => {
    const iniciar = vi.fn(async () => ({ idToken: 'token_nativo_de_google_valido' }));
    const servicio = configurar(() => Promise.resolve({ iniciar }));

    await expect(servicio.iniciar()).resolves.toEqual({
      id_token: 'token_nativo_de_google_valido',
    });
    expect(iniciar).toHaveBeenCalledExactlyOnceWith(clienteIdPrueba);
  });

  it('rechaza una respuesta nativa sin token y evita solicitudes concurrentes', async () => {
    let resolver: ((valor: { idToken: string }) => void) | undefined;
    const servicio = configurar(() =>
      Promise.resolve({
        iniciar: () =>
          new Promise<{ idToken: string }>((resolve) => {
            resolver = resolve;
          }),
      }),
    );
    const pendiente = servicio.iniciar();
    await expect(servicio.iniciar()).rejects.toMatchObject({
      status: 409,
      code: 'ESTADO_INVALIDO',
    });
    resolver?.({ idToken: '' });
    await expect(pendiente).rejects.toMatchObject({ status: 401, code: 'NO_AUTENTICADO' });
  });

  it('traduce el fallo del puente a un error recuperable de conexión', async () => {
    const servicio = configurar(() => Promise.reject(new Error('puente no disponible')));
    await expect(servicio.iniciar()).rejects.toMatchObject({ status: 0, code: 'SIN_CONEXION' });
  });
});
