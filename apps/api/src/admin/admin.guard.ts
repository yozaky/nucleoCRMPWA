import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntornoApi } from '../config/entorno.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { SESION_AUTENTICADA, type PeticionConSesion } from '../common/tenant-context.js';

@Injectable()
export class OperadorPlanesGuard implements CanActivate {
  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {}

  canActivate(contexto: ExecutionContext): boolean {
    const sesion = contexto.switchToHttp().getRequest<PeticionConSesion>()[SESION_AUTENTICADA];
    if (!sesion) throw new UnauthorizedException();
    this.exigir(sesion.usuario_id);
    return true;
  }

  exigir(usuarioId: string): void {
    const operadores = this.entorno.get('OPERADORES_PLANES_IDS', { infer: true });
    if (!operadores.includes(usuarioId)) {
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Se requiere autorización de operación de Núcleo para cambiar el plan.',
      );
    }
  }
}
