import { applyDecorators, Injectable, SetMetadata, UseInterceptors } from '@nestjs/common';
import type { CanActivate, CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { concatMap, defer, from, type Observable } from 'rxjs';
import { Permisos } from '../auth/permisos.guard.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';

export const REQUIERE_ROL_SISTEMA = Symbol('requiere_rol_sistema');

export function RolSistema() {
  return applyDecorators(
    Permisos('plan.administrar'),
    SetMetadata(REQUIERE_ROL_SISTEMA, true),
    UseInterceptors(RolSistemaInterceptor),
  );
}

@Injectable()
export class RolSistemaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
  ) {}

  async canActivate(contexto?: ExecutionContext): Promise<boolean> {
    if (contexto) {
      const requiere = this.reflector.getAllAndOverride<boolean>(REQUIERE_ROL_SISTEMA, [
        contexto.getHandler(),
        contexto.getClass(),
      ]);
      if (requiere === false) return true;
    }
    await this.exigir();
    return true;
  }

  async exigir(): Promise<void> {
    await this.autorizacion.exigir('plan.administrar');
    const sesion = this.tenant.sesion;
    const db = this.tenant.db;
    const membresia = await db.membresia.findFirst({
      where: {
        id: sesion.membresia_id,
        empresa_id: sesion.empresa_id,
        usuario_id: sesion.usuario_id,
      },
      select: {
        rol: { select: { es_sistema: true, empresa_id: true } },
      },
    });

    if (!membresia || !membresia.rol.es_sistema || membresia.rol.empresa_id !== null) {
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Se requiere un rol de sistema para acceder a esta función.',
      );
    }
  }
}

@Injectable()
export class RolSistemaInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(private readonly guard: RolSistemaGuard) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    return defer(() => from(this.guard.canActivate(contexto))).pipe(
      concatMap(() => siguiente.handle()),
    );
  }
}
