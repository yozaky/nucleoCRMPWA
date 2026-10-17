import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { compararVersionesApp, esVersionApp } from 'shared';
import { REQUIERE_SESION } from '../auth/jwt-auth.guard.js';
import type { EntornoApi } from '../config/entorno.js';
import { ProblemException } from './problem-details.filter.js';

/** Antes de abrir una transacción; nunca devuelve la cabecera recibida. */
@Injectable()
export class VersionAppGuard implements CanActivate {
  constructor(
    private readonly configuracion: ConfigService<EntornoApi, true>,
    private readonly reflector: Reflector,
  ) {}

  canActivate(contexto: ExecutionContext): boolean {
    if (contexto.getType() !== 'http') return true;
    const privada =
      this.reflector.getAllAndOverride<boolean>(REQUIERE_SESION, [
        contexto.getHandler(),
        contexto.getClass(),
      ]) ?? true;
    if (!privada) return true;
    const version =
      contexto.switchToHttp().getRequest<Request>().headers['x-app-version'] ?? '0.0.0';
    const minima = this.configuracion.get('MIN_APP_VERSION', { infer: true });
    if (!esVersionApp(version) || compararVersionesApp(version, minima) < 0)
      throw new ProblemException(
        426,
        'ACTUALIZAR_APP',
        'Actualiza Núcleo y vuelve a abrir la aplicación para continuar.',
      );
    return true;
  }
}
