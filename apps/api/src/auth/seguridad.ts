import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hash, verify, type Algorithm } from '@node-rs/argon2';
import { createHash, randomBytes } from 'node:crypto';
import { idSchema, passwordEntradaSchema, ROLES } from 'shared';
import { z } from 'zod';
import type { IdentidadSesion } from '../common/tenant-context.js';
import type { EntornoApi } from '../config/entorno.js';

export const DURACION_ACCESS_SEGUNDOS = 900;
export const DURACION_REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
export const DURACION_VERIFICACION_MS = 24 * 60 * 60 * 1000;
const EMISOR = 'nucleo-api';
const AUDIENCIA = 'nucleo-app';
// La biblioteca declara un const enum ambiental incompatible con isolatedModules.
const ARGON2ID: Algorithm = 2;
const identidadClaimsSchema = z.strictObject({
  sub: idSchema,
  emp: idSchema,
  mem: idSchema,
  rol: z.enum(ROLES),
  sid: idSchema,
});
const claimsSchema = identidadClaimsSchema
  .extend({
    iat: z.int().nonnegative(),
    exp: z.int().positive(),
    iss: z.literal(EMISOR),
    aud: z.literal(AUDIENCIA),
  })
  .refine((valor) => valor.exp > valor.iat && valor.exp - valor.iat <= DURACION_ACCESS_SEGUNDOS);

export interface AccesoVerificado {
  readonly identidad: IdentidadSesion;
  readonly sesion_id: string;
}

@Injectable()
export class PasswordService {
  async crear(password: string): Promise<string> {
    passwordEntradaSchema.parse(password);
    return hash(password, {
      algorithm: ARGON2ID,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
      outputLen: 32,
    });
  }

  async comprobar(passwordHash: string, password: string): Promise<boolean> {
    if (password.length < 10 || password.length > 128) return false;
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }
}

/** La base solo recibe el resumen; el token original se entrega una vez. */
export function crearTokenOpaco(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: resumirToken(token) };
}

export function resumirToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

@Injectable()
export class AccessTokenService {
  private readonly jwt = new JwtService();

  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {}

  private get secreto(): Buffer {
    const secreto = this.entorno.get('JWT_ACCESS_SECRET', { infer: true });
    if (!secreto) throw new Error('Configura JWT_ACCESS_SECRET para habilitar autenticación.');
    return Buffer.from(secreto, 'hex');
  }

  async crear(identidad: IdentidadSesion, sesionId: string): Promise<string> {
    const datos = identidadClaimsSchema.parse({
      sub: identidad.usuario_id,
      emp: identidad.empresa_id,
      mem: identidad.membresia_id,
      rol: identidad.rol,
      sid: sesionId,
    });
    return this.jwt.signAsync(datos, {
      secret: this.secreto,
      algorithm: 'HS256',
      expiresIn: DURACION_ACCESS_SEGUNDOS,
      issuer: EMISOR,
      audience: AUDIENCIA,
    });
  }

  async verificar(token: string): Promise<AccesoVerificado> {
    const secreto = this.secreto;
    try {
      const datos: unknown = await this.jwt.verifyAsync(token, {
        secret: secreto,
        algorithms: ['HS256'],
        issuer: EMISOR,
        audience: AUDIENCIA,
        maxAge: DURACION_ACCESS_SEGUNDOS,
      });
      const claims = claimsSchema.parse(datos);
      if (claims.iat > Math.floor(Date.now() / 1000)) throw new Error('Fecha futura.');
      return {
        identidad: Object.freeze({
          usuario_id: claims.sub,
          empresa_id: claims.emp,
          membresia_id: claims.mem,
          rol: claims.rol,
        }),
        sesion_id: claims.sid,
      };
    } catch {
      throw new UnauthorizedException('La sesión venció o no es válida.');
    }
  }
}
