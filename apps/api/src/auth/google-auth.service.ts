import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fotoGoogleUrlSchema, type GoogleAuthEntrada } from 'shared';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { EntornoApi } from '../config/entorno.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { DatosAuditoria } from '../common/bitacora.service.js';
import { RegistroService } from './registro.service.js';
import { SesionesService, type TokensSesion } from './sesiones.service.js';

export interface GoogleTokenInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string | undefined;
  picture?: string | undefined;
}

@Injectable()
export class GoogleTokenVerifier {
  async verificar(idToken: string, clientIdEsperado: string): Promise<GoogleTokenInfo> {
    const respuesta = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    );
    if (!respuesta.ok) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'El token de Google no es válido o ha expirado.',
      );
    }
    const datos = (await respuesta.json()) as Record<string, unknown>;
    const iss = String(datos['iss'] ?? '');
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(iss)) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'El emisor del token de Google no es válido.',
      );
    }
    if (datos['aud'] !== clientIdEsperado) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'La audiencia del token de Google no coincide.',
      );
    }
    const emailVerificado = datos['email_verified'] === true || datos['email_verified'] === 'true';
    if (!emailVerificado) {
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La cuenta de Google debe tener el correo verificado.',
      );
    }
    const sub = String(datos['sub'] ?? '');
    const email = String(datos['email'] ?? '');
    if (!sub || !email) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'El token de Google no contiene la identidad requerida.',
      );
    }
    return {
      sub,
      email,
      email_verified: true,
      name: datos['name'] ? String(datos['name']) : undefined,
      picture: datos['picture'] ? String(datos['picture']) : undefined,
    };
  }

  async intercambiarCodigo(
    code: string,
    clientId: string,
    clientSecret: string,
  ): Promise<GoogleTokenInfo> {
    const cuerpo = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      redirect_uri: 'postmessage',
    });
    const respuesta = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cuerpo.toString(),
    });
    if (!respuesta.ok) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'El código de autorización de Google no es válido.',
      );
    }
    const datos = (await respuesta.json()) as Record<string, unknown>;
    const idToken = String(datos['id_token'] ?? '');
    if (!idToken) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'Google no emitió el token de identidad esperado.',
      );
    }
    return this.verificar(idToken, clientId);
  }
}

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entorno: ConfigService<EntornoApi, true>,
    private readonly sesiones: SesionesService,
    private readonly registro: RegistroService,
    private readonly verifier: GoogleTokenVerifier,
  ) {}

  async autenticar(entrada: GoogleAuthEntrada, auditoria?: DatosAuditoria): Promise<TokensSesion> {
    const clientId = this.entorno.get('GOOGLE_CLIENT_ID', { infer: true });
    if (!clientId) {
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'El inicio de sesión con Google no está habilitado.',
      );
    }

    let payload: GoogleTokenInfo;
    if (entrada.id_token) {
      payload = await this.verifier.verificar(entrada.id_token, clientId);
    } else if (entrada.code) {
      const clientSecret = this.entorno.get('GOOGLE_CLIENT_SECRET', { infer: true });
      if (!clientSecret) {
        throw new ProblemException(
          403,
          'SIN_PERMISO',
          'El secreto de cliente de Google no está configurado.',
        );
      }
      payload = await this.verifier.intercambiarCodigo(entrada.code, clientId, clientSecret);
    } else {
      throw new ProblemException(
        400,
        'VALIDACION',
        'Se requiere id_token o code para autenticar con Google.',
      );
    }

    const correoNormalizado = payload.email.trim().toLowerCase();
    const foto = fotoGoogleUrlSchema.safeParse(payload.picture);
    const foto_google_url = foto.success ? foto.data : null;
    const ahora = new Date();

    const resultado = await this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        await db.$queryRaw`SELECT 1::int AS bloqueo FROM pg_advisory_xact_lock(185318, hashtext(${correoNormalizado}))`;

        let usuario = await db.usuario.findFirst({
          where: {
            OR: [{ google_id: payload.sub }, { correo: correoNormalizado }],
          },
        });

        if (usuario) {
          await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario.id}::uuid FOR UPDATE`;
          usuario = await db.usuario.findUnique({ where: { id: usuario.id } });
          if (
            !usuario ||
            usuario.estado !== 'activo' ||
            (usuario.bloqueado_hasta && usuario.bloqueado_hasta > ahora)
          ) {
            return null;
          }

          const actualizaciones: Prisma.UsuarioUpdateInput = {};
          if (usuario.google_id !== payload.sub) {
            actualizaciones.google_id = payload.sub;
          }
          if ((usuario.foto_google_url ?? null) !== foto_google_url)
            actualizaciones.foto_google_url = foto_google_url;
          if (!usuario.correo_verificado_en) {
            actualizaciones.correo_verificado_en = ahora;
          }
          if (Object.keys(actualizaciones).length > 0) {
            usuario = await db.usuario.update({
              where: { id: usuario.id },
              data: actualizaciones,
            });
          }
        } else {
          const nombreUsuario =
            payload.name?.trim() || correoNormalizado.split('@')[0] || 'Usuario';
          usuario = await db.usuario.create({
            data: {
              correo: correoNormalizado,
              nombre: nombreUsuario,
              google_id: payload.sub,
              foto_google_url,
              correo_verificado_en: ahora,
              password_hash: null,
              estado: 'activo',
            },
          });

          await this.registro.inicializarEmpresaEnTransaccion(db, usuario.id, 'Mi Negocio', ahora);
        }

        return this.sesiones.emitirSesionParaUsuario(db, usuario.id, ahora, auditoria);
      },
      { maxWait: 5000, timeout: 15_000 },
    );

    if (!resultado) {
      throw new ProblemException(
        401,
        'NO_AUTENTICADO',
        'No fue posible iniciar sesión con la cuenta de Google indicada.',
      );
    }

    return resultado;
  }
}
