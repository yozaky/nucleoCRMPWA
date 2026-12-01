import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ClsService } from 'nestjs-cls';
import { ROLES, idSchema } from 'shared';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { fijarSesionUtc, PrismaService } from './prisma.js';

const identidadSesionSchema = z.strictObject({
  usuario_id: idSchema,
  empresa_id: idSchema,
  membresia_id: idSchema,
  rol: z.enum(ROLES),
});

export type IdentidadSesion = Readonly<z.infer<typeof identidadSesionSchema>>;

// Solo la guardia que verifica el token debe asignar esta propiedad del servidor.
export const SESION_AUTENTICADA = Symbol('sesion_autenticada');
export const SESION_TOKEN_ID = Symbol('sesion_token_id');
const CONTEXTO_EMPRESA = Symbol('contexto_empresa');

export interface PeticionConSesion extends Request {
  [SESION_AUTENTICADA]?: IdentidadSesion;
  [SESION_TOKEN_ID]?: string;
}

interface AlmacenEmpresa {
  readonly sesion: IdentidadSesion;
  readonly db: Prisma.TransactionClient;
}

@Injectable()
export class TenantContext {
  constructor(
    private readonly cls: ClsService,
    private readonly prisma: PrismaService,
  ) {}

  private get actual(): AlmacenEmpresa | undefined {
    return this.cls.get<AlmacenEmpresa | undefined>(CONTEXTO_EMPRESA);
  }

  get sesion(): IdentidadSesion {
    const actual = this.actual;
    if (!actual) throw new UnauthorizedException('Se requiere una sesión con empresa activa.');
    return actual.sesion;
  }

  get db(): Prisma.TransactionClient {
    const actual = this.actual;
    if (!actual) throw new UnauthorizedException('Se requiere una transacción de empresa.');
    return actual.db;
  }

  /** También sirve para trabajos de una empresa, con identidad obtenida del servidor. */
  async ejecutar<T>(
    identidad: unknown,
    trabajo: () => Promise<T>,
    opciones?: { timeoutMs?: number | undefined },
  ): Promise<T> {
    const validacion = identidadSesionSchema.safeParse(identidad);
    if (!validacion.success) throw new UnauthorizedException('La sesión no es válida.');
    const sesion = Object.freeze(validacion.data);
    // Rutas marcadas como lentas (lotes de sincronización sobre un pooler con
    // latencia por consulta) piden un techo mayor; nunca menor al de base.
    const timeout = Math.min(Math.max(opciones?.timeoutMs ?? 15_000, 15_000), 120_000);
    const existente = this.actual;
    if (existente) {
      if (
        Object.entries(sesion).some(
          ([clave, valor]) => existente.sesion[clave as keyof IdentidadSesion] !== valor,
        )
      ) {
        throw new ForbiddenException('La sesión no puede cambiar dentro de una operación.');
      }
      return trabajo();
    }
    return this.cls.run(() =>
      this.prisma.cliente.$transaction(
        (db) => this.vincular(sesion, db, trabajo),
        // Cada conteo posterior al bloqueo debe ver los cambios ya confirmados por otra petición.
        { maxWait: 5000, timeout, isolationLevel: 'ReadCommitted' },
      ),
    );
  }

  /** Vincula una transacción que abrió el llamador de confianza. */
  async ejecutarEnTransaccion<T>(
    identidad: IdentidadSesion,
    db: Prisma.TransactionClient,
    trabajo: () => Promise<T>,
  ): Promise<T> {
    if (this.actual) throw new ForbiddenException('Ya hay una transacción de empresa activa.');
    const sesion = Object.freeze(identidadSesionSchema.parse(identidad));
    return this.cls.run(() => this.vincular(sesion, db, trabajo));
  }

  private async vincular<T>(
    sesion: IdentidadSesion,
    db: Prisma.TransactionClient,
    trabajo: () => Promise<T>,
  ): Promise<T> {
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${sesion.empresa_id}, true)`;
    await fijarSesionUtc(db);
    this.cls.set(CONTEXTO_EMPRESA, { sesion, db } satisfies AlmacenEmpresa);
    try {
      return await trabajo();
    } finally {
      // También invalida contextos heredados por tareas que no se esperaron.
      this.cls.set(CONTEXTO_EMPRESA, undefined);
    }
  }
}
