import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { concatMap, defer, from, type Observable } from 'rxjs';
import { idSchema } from 'shared';
import {
  SESION_AUTENTICADA,
  SESION_TOKEN_ID,
  TenantContext,
  type PeticionConSesion,
} from '../common/tenant-context.js';
import { REQUIERE_SESION } from './jwt-auth.guard.js';

@Injectable()
export class SesionVigenteInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(
    private readonly tenant: TenantContext,
    private readonly reflector: Reflector,
  ) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    const requiere = this.reflector.getAllAndOverride<boolean>(REQUIERE_SESION, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    const sesionId = peticion[SESION_TOKEN_ID];
    if (!requiere && sesionId === undefined) return siguiente.handle();
    const validacionId = idSchema.safeParse(sesionId);
    if (!peticion[SESION_AUTENTICADA] || !validacionId.success) throw new UnauthorizedException();
    // TenantInterceptor debe envolver este observable para conservar la misma transacción.
    return defer(() => from(this.validar(validacionId.data))).pipe(
      concatMap(() => siguiente.handle()),
    );
  }

  private async validar(sesionId: string): Promise<void> {
    const { usuario_id, empresa_id, membresia_id, rol } = this.tenant.sesion;
    const db = this.tenant.db;
    const ahora = new Date();
    const sesion = await db.sesion.findFirst({
      where: {
        id: sesionId,
        usuario_id,
        empresa_id,
        usada_en: null,
        revocada_en: null,
        expira_en: { gt: ahora },
      },
      select: { id: true },
    });
    if (!sesion) throw new UnauthorizedException();
    const membresia = await db.membresia.findFirst({
      where: {
        id: membresia_id,
        empresa_id,
        usuario_id,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        rol: { is: { clave: rol } },
        empresa: { is: { estado: 'activa' } },
        usuario: { is: { estado: 'activo', correo_verificado_en: { not: null } } },
      },
      select: { id: true },
    });
    if (!membresia) throw new UnauthorizedException();
  }
}
