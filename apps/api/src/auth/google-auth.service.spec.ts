import { describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import {
  GoogleAuthService,
  GoogleTokenVerifier,
  type GoogleTokenInfo,
} from './google-auth.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { EntornoApi } from '../config/entorno.js';
import type { PrismaService } from '../common/prisma.js';
import type { SesionesService } from './sesiones.service.js';
import type { RegistroService } from './registro.service.js';

describe('GoogleAuthService', () => {
  const clienteId = '123456789-google.apps.googleusercontent.com';

  const mockConfig = (clientId?: string, clientSecret?: string) =>
    ({
      get: jest.fn((clave: string) => {
        if (clave === 'GOOGLE_CLIENT_ID') return clientId;
        if (clave === 'GOOGLE_CLIENT_SECRET') return clientSecret;
        return undefined;
      }),
    }) as unknown as ConfigService<EntornoApi, true>;

  it('lanza 503 si GOOGLE_CLIENT_ID no esta configurado', async () => {
    const servicio = new GoogleAuthService(
      {} as unknown as PrismaService,
      mockConfig(undefined),
      {} as unknown as SesionesService,
      {} as unknown as RegistroService,
      {} as unknown as GoogleTokenVerifier,
    );
    await expect(servicio.autenticar({ id_token: 'token_de_prueba' })).rejects.toThrow(
      ProblemException,
    );
  });

  it('lanza 503 si se provee code pero GOOGLE_CLIENT_SECRET no esta configurado', async () => {
    const servicio = new GoogleAuthService(
      {} as unknown as PrismaService,
      mockConfig(clienteId, undefined),
      {} as unknown as SesionesService,
      {} as unknown as RegistroService,
      {} as unknown as GoogleTokenVerifier,
    );
    await expect(servicio.autenticar({ code: 'codigo_prueba' })).rejects.toThrow(ProblemException);
  });

  it('autentica usuario existente vinculando google_id y emitiendo sesion', async () => {
    const payloadMock: GoogleTokenInfo = {
      sub: 'google_sub_123',
      email: 'usuario@ejemplo.invalid',
      email_verified: true,
      name: 'Usuario Google',
      picture: 'https://lh3.googleusercontent.com/a/foto-sintetica',
    };

    const verifierMock = {
      verificar: jest.fn<() => Promise<GoogleTokenInfo>>().mockResolvedValue(payloadMock),
    } as unknown as GoogleTokenVerifier;

    const usuarioMock = {
      id: '0192e6f0-7c00-7000-8000-000000000001',
      correo: 'usuario@ejemplo.invalid',
      estado: 'activo',
      bloqueado_hasta: null,
      google_id: null,
      correo_verificado_en: null,
    };

    const txMock = {
      $queryRaw: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      usuario: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(usuarioMock),
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue(usuarioMock),
        update: jest.fn<(entrada: unknown) => Promise<unknown>>().mockResolvedValue({
          ...usuarioMock,
          google_id: 'google_sub_123',
          correo_verificado_en: new Date(),
        }),
      },
    };

    const prismaMock = {
      cliente: {
        $transaction: jest.fn((cb: (db: unknown) => unknown) => cb(txMock)),
      },
    } as unknown as PrismaService;

    const tokensEsperados = {
      access_token: 'jwt_access',
      refresh_token: 'refresh_tok',
      token_type: 'Bearer' as const,
      expires_in: 900,
    };

    const sesionesMock = {
      emitirSesionParaUsuario: jest.fn<() => Promise<unknown>>().mockResolvedValue(tokensEsperados),
    } as unknown as SesionesService;

    const registroMock = {
      inicializarEmpresaEnTransaccion: jest.fn<() => Promise<unknown>>(),
    } as unknown as RegistroService;

    const servicio = new GoogleAuthService(
      prismaMock,
      mockConfig(clienteId),
      sesionesMock,
      registroMock,
      verifierMock,
    );

    const resultado = await servicio.autenticar({ id_token: 'token_valido' });
    expect(resultado).toEqual(tokensEsperados);
    expect(verifierMock.verificar).toHaveBeenCalledWith('token_valido', clienteId);
    expect(txMock.usuario.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ foto_google_url: payloadMock.picture }),
      }),
    );
    expect(sesionesMock.emitirSesionParaUsuario).toHaveBeenCalled();
  });

  it('crea usuario nuevo e inicializa empresa si el usuario no existe', async () => {
    const payloadMock: GoogleTokenInfo = {
      sub: 'google_sub_nuevo',
      email: 'nuevo@ejemplo.invalid',
      email_verified: true,
      name: 'Nuevo Usuario',
      picture: 'https://lh3.googleusercontent.com.example.test/foto',
    };

    const verifierMock = {
      verificar: jest.fn<() => Promise<GoogleTokenInfo>>().mockResolvedValue(payloadMock),
    } as unknown as GoogleTokenVerifier;

    const nuevoUsuarioId = '0192e6f0-7c00-7000-8000-000000000002';
    const txMock = {
      $queryRaw: jest.fn<() => Promise<unknown>>().mockResolvedValue([]),
      usuario: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(null),
        create: jest.fn<(entrada: unknown) => Promise<unknown>>().mockResolvedValue({
          id: nuevoUsuarioId,
          correo: 'nuevo@ejemplo.invalid',
          nombre: 'Nuevo Usuario',
          google_id: 'google_sub_nuevo',
        }),
      },
    };

    const prismaMock = {
      cliente: {
        $transaction: jest.fn((cb: (db: unknown) => unknown) => cb(txMock)),
      },
    } as unknown as PrismaService;

    const tokensEsperados = {
      access_token: 'jwt_nuevo',
      refresh_token: 'refresh_nuevo',
      token_type: 'Bearer' as const,
      expires_in: 900,
    };

    const sesionesMock = {
      emitirSesionParaUsuario: jest.fn<() => Promise<unknown>>().mockResolvedValue(tokensEsperados),
    } as unknown as SesionesService;

    const registroMock = {
      inicializarEmpresaEnTransaccion: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        empresaId: 'empresa_id_1',
        membresiaId: 'membresia_id_1',
      }),
    } as unknown as RegistroService;

    const servicio = new GoogleAuthService(
      prismaMock,
      mockConfig(clienteId),
      sesionesMock,
      registroMock,
      verifierMock,
    );

    const resultado = await servicio.autenticar({ id_token: 'token_nuevo' });
    expect(resultado).toEqual(tokensEsperados);
    expect(txMock.usuario.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ foto_google_url: null }),
      }),
    );
    expect(registroMock.inicializarEmpresaEnTransaccion).toHaveBeenCalled();
    expect(sesionesMock.emitirSesionParaUsuario).toHaveBeenCalledWith(
      expect.objectContaining({ $queryRaw: txMock.$queryRaw }),
      nuevoUsuarioId,
      expect.any(Date),
      undefined,
    );
  });
});

describe('GoogleTokenVerifier', () => {
  const clienteId = '123456789-google.apps.googleusercontent.com';
  const verifier = new GoogleTokenVerifier();

  it('rechaza cuando la respuesta de Google no es exitosa', async () => {
    const fetchOriginal = global.fetch;
    global.fetch = jest.fn<() => Promise<Response>>().mockResolvedValue({
      ok: false,
    } as Response);
    try {
      await expect(verifier.verificar('token_falso', clienteId)).rejects.toThrow(ProblemException);
    } finally {
      global.fetch = fetchOriginal;
    }
  });

  it('rechaza emisor inválido', async () => {
    const fetchOriginal = global.fetch;
    global.fetch = jest.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          iss: 'https://hacker.com',
          aud: clienteId,
          sub: '123',
          email: 'test@ejemplo.invalid',
          email_verified: 'true',
        }),
    } as Response);
    try {
      await expect(verifier.verificar('token_valido', clienteId)).rejects.toThrow(ProblemException);
    } finally {
      global.fetch = fetchOriginal;
    }
  });

  it('rechaza audiencia distinta al cliente configurado', async () => {
    const fetchOriginal = global.fetch;
    global.fetch = jest.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          iss: 'https://accounts.google.com',
          aud: 'otra-app.apps.googleusercontent.com',
          sub: '123',
          email: 'test@ejemplo.invalid',
          email_verified: 'true',
        }),
    } as Response);
    try {
      await expect(verifier.verificar('token_valido', clienteId)).rejects.toThrow(ProblemException);
    } finally {
      global.fetch = fetchOriginal;
    }
  });

  it('rechaza correo de Google no verificado', async () => {
    const fetchOriginal = global.fetch;
    global.fetch = jest.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          iss: 'https://accounts.google.com',
          aud: clienteId,
          sub: '123',
          email: 'test@ejemplo.invalid',
          email_verified: false,
        }),
    } as Response);
    try {
      await expect(verifier.verificar('token_valido', clienteId)).rejects.toThrow(ProblemException);
    } finally {
      global.fetch = fetchOriginal;
    }
  });

  it('acepta token emitido por accounts.google.com con datos correctos', async () => {
    const fetchOriginal = global.fetch;
    global.fetch = jest.fn<() => Promise<Response>>().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          iss: 'https://accounts.google.com',
          aud: clienteId,
          sub: 'sub_valido_999',
          email: 'usuario@ejemplo.invalid',
          email_verified: 'true',
          name: 'Nombre Usuario',
        }),
    } as Response);
    try {
      const info = await verifier.verificar('token_valido', clienteId);
      expect(info.sub).toBe('sub_valido_999');
      expect(info.email).toBe('usuario@ejemplo.invalid');
      expect(info.name).toBe('Nombre Usuario');
    } finally {
      global.fetch = fetchOriginal;
    }
  });
});
