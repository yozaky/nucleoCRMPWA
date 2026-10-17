import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { SESION_AUTENTICADA, type PeticionConSesion } from '../common/tenant-context.js';

/** Conserva además el límite por IP; el identificador solo lo asigna JwtAuthGuard. */
@Injectable()
export class UsuarioThrottlerGuard extends ThrottlerGuard {
  protected override headerPrefix = 'X-RateLimit-Usuario';

  protected override async shouldSkip(contexto: ExecutionContext): Promise<boolean> {
    if (contexto.getType() !== 'http') return true;
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    return peticion[SESION_AUTENTICADA] === undefined;
  }

  protected override async getTracker(peticion: Record<string, unknown>): Promise<string> {
    const sesion = (peticion as unknown as PeticionConSesion)[SESION_AUTENTICADA];
    if (!sesion) throw new UnauthorizedException();
    return `usuario:${sesion.usuario_id}`;
  }
}
