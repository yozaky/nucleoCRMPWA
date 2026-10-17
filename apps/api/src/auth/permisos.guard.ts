import { applyDecorators, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISOS } from 'shared';
import type { Permiso } from 'shared';
import { z } from 'zod';
import { Autenticado } from './jwt-auth.guard.js';
import { AutorizacionService } from './autorizacion.service.js';

const PERMISOS_REQUERIDOS = Symbol('permisos_requeridos');

export function permisosRequeridos(contexto: ExecutionContext, reflector: Reflector): Permiso[] {
  return [
    ...new Set(
      reflector.getAllAndMerge<Permiso[]>(PERMISOS_REQUERIDOS, [
        contexto.getClass(),
        contexto.getHandler(),
      ]) ?? [],
    ),
  ];
}

export function Permisos(...permisos: [Permiso, ...Permiso[]]) {
  const requeridos = z.array(z.enum(PERMISOS)).min(1).parse(permisos);
  return applyDecorators(Autenticado(), SetMetadata(PERMISOS_REQUERIDOS, requeridos));
}

/** SesionVigenteInterceptor ya comprobó identidad; esta guardia se invoca dentro de la misma transacción. */
@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly autorizacion: AutorizacionService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const permisos = permisosRequeridos(contexto, this.reflector);
    if (permisos.length) await this.autorizacion.exigir(...permisos);
    return true;
  }
}
