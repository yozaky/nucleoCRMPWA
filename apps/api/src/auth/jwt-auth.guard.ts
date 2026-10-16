import {
  applyDecorators,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  SESION_AUTENTICADA,
  SESION_TOKEN_ID,
  type PeticionConSesion,
} from '../common/tenant-context.js';
import { AccessTokenService } from './seguridad.js';

export const REQUIERE_SESION = Symbol('requiere_sesion');

/** La firma se verifica antes de abrir la transacción; la vigencia se comprueba dentro. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokens: AccessTokenService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    if (contexto.getType() !== 'http') throw new UnauthorizedException();
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    delete peticion[SESION_AUTENTICADA];
    delete peticion[SESION_TOKEN_ID];
    const cabecera = peticion.headers.authorization;
    const coincidencia =
      cabecera && cabecera.length <= 4096
        ? /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(cabecera)
        : null;
    const token = coincidencia?.[1];
    if (!token) throw new UnauthorizedException();
    const acceso = await this.tokens.verificar(token);
    peticion[SESION_AUTENTICADA] = acceso.identidad;
    peticion[SESION_TOKEN_ID] = acceso.sesion_id;
    return true;
  }
}

export function Autenticado() {
  return applyDecorators(
    SetMetadata(REQUIERE_SESION, true),
    UseGuards(JwtAuthGuard),
    ApiBearerAuth(),
  );
}
