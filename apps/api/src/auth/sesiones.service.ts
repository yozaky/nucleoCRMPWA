import { Injectable } from '@nestjs/common';
import { ROLES, crearId, loginEntradaSchema, type LoginEntrada } from 'shared';
import { z } from 'zod';
import { PrismaService } from '../common/prisma.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { IdentidadSesion } from '../common/tenant-context.js';
import {
  AccessTokenService,
  crearTokenOpaco,
  DURACION_ACCESS_SEGUNDOS,
  DURACION_REFRESH_MS,
  PasswordService,
} from './seguridad.js';

export interface TokensSesion {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: 900;
}
const BLOQUEO_MS = 15 * 60 * 1000;
const MAX_INTENTOS = 5;

@Injectable()
export class SesionesService {
  private hashFicticio: Promise<string> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly accesos: AccessTokenService,
  ) {}

  async login(entrada: LoginEntrada): Promise<TokensSesion> {
    const datos = loginEntradaSchema.parse(entrada);
    const usuario = await this.prisma.cliente.usuario.findUnique({
      where: { correo: datos.correo },
    });
    let hashPassword = usuario?.password_hash;
    if (!hashPassword) {
      this.hashFicticio ??= this.passwords.crear(crearTokenOpaco().token);
      hashPassword = await this.hashFicticio;
    }
    const coincide = await this.passwords.comprobar(hashPassword, datos.password);
    if (!usuario) throw this.credencialesInvalidas();
    const resultado = await this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario.id}::uuid FOR UPDATE`;
        const actual = await db.usuario.findUnique({ where: { id: usuario.id } });
        const ahora = new Date();
        if (
          !actual ||
          actual.estado !== 'activo' ||
          actual.password_hash !== usuario.password_hash ||
          (actual.bloqueado_hasta && actual.bloqueado_hasta > ahora)
        )
          return null;
        if (!coincide) {
          const intentos = actual.bloqueado_hasta ? 1 : actual.intentos_fallidos + 1;
          await db.usuario.update({
            where: { id: actual.id },
            data: {
              intentos_fallidos: intentos,
              bloqueado_hasta:
                intentos >= MAX_INTENTOS ? new Date(ahora.getTime() + BLOQUEO_MS) : null,
            },
            select: { id: true },
          });
          return null;
        }
        if (!actual.correo_verificado_en) return 'verificar' as const;
        // La proyección solo localiza identidades; membresía, rol y empresa se validan con RLS.
        const candidatas = await db.accesoMembresia.findMany({
          where: { usuario_id: actual.id },
          orderBy: { membresia_id: 'asc' },
        });
        let identidad: IdentidadSesion | undefined;
        for (const candidata of candidatas) {
          await db.$queryRaw`SELECT set_config('app.empresa_id', ${candidata.empresa_id}, true)`;
          const membresia = await db.membresia.findFirst({
            where: {
              id: candidata.membresia_id,
              usuario_id: actual.id,
              estado: 'activa',
              eliminado_en: null,
              desde: { lte: ahora },
              OR: [{ hasta: null }, { hasta: { gt: ahora } }],
            },
            select: {
              id: true,
              empresa_id: true,
              rol: { select: { clave: true } },
              empresa: { select: { estado: true } },
            },
          });
          if (membresia?.empresa.estado === 'activa') {
            identidad = {
              usuario_id: actual.id,
              empresa_id: membresia.empresa_id,
              membresia_id: membresia.id,
              rol: z.enum(ROLES).parse(membresia.rol.clave),
            };
            break;
          }
        }
        if (!identidad) return null;
        const refresh = crearTokenOpaco();
        const sesion = await db.sesion.create({
          data: {
            usuario_id: actual.id,
            empresa_id: identidad.empresa_id,
            refresh_hash: refresh.hash,
            familia_id: crearId(),
            expira_en: new Date(ahora.getTime() + DURACION_REFRESH_MS),
          },
          select: { id: true },
        });
        const access = await this.accesos.crear(identidad, sesion.id);
        await db.usuario.update({
          where: { id: actual.id },
          data: { intentos_fallidos: 0, bloqueado_hasta: null, ultimo_acceso_en: ahora },
          select: { id: true },
        });
        return {
          access_token: access,
          refresh_token: refresh.token,
          token_type: 'Bearer' as const,
          expires_in: DURACION_ACCESS_SEGUNDOS,
        } satisfies TokensSesion;
      },
      { maxWait: 5000, timeout: 15_000 },
    );
    // El rechazo sucede después del COMMIT para conservar intentos y bloqueo temporal.
    if (resultado === 'verificar')
      throw new ProblemException(403, 'SIN_PERMISO', 'Verifica tu correo antes de iniciar sesión.');
    if (!resultado) throw this.credencialesInvalidas();
    return resultado;
  }

  private credencialesInvalidas(): ProblemException {
    return new ProblemException(
      401,
      'NO_AUTENTICADO',
      'Revisa tu correo y contraseña. Si hubo varios intentos, espera 15 minutos.',
    );
  }
}
