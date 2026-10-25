import { applyDecorators, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CAPACIDADES } from 'shared';
import type { Capacidad } from 'shared';
import { z } from 'zod';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { permisosRequeridos } from '../auth/permisos.guard.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { DerechosService } from './derechos.service.js';

const CAPACIDADES_REQUERIDAS = Symbol('capacidades_requeridas');
const OPERACION_DE_CONSULTA = Symbol('operacion_de_consulta');
/** Solo para peticiones con cuerpo que no escriben y cuyos permisos son de consulta. */
export function OperacionDeConsulta() {
  return SetMetadata(OPERACION_DE_CONSULTA, true);
}

export function RequiereCapacidad(...capacidades: [Capacidad, ...Capacidad[]]) {
  const requeridas = z.array(z.enum(CAPACIDADES)).min(1).parse(capacidades);
  return applyDecorators(Autenticado(), SetMetadata(CAPACIDADES_REQUERIDAS, requeridas));
}

@Injectable()
export class CapacidadGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly derechos: DerechosService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const capacidades =
      this.reflector.getAllAndMerge<Capacidad[]>(CAPACIDADES_REQUERIDAS, [
        contexto.getClass(),
        contexto.getHandler(),
      ]) ?? [];
    const permisos = permisosRequeridos(contexto, this.reflector);
    // Health/auth y consultas técnicas de cuenta no son operaciones de negocio.
    if (!capacidades.length && !permisos.length) return true;
    const derechos = await this.derechos.vigentes();
    const exportacion =
      permisos.includes('datos.exportar') &&
      permisos.every((permiso) => permiso === 'datos.exportar' || permiso.endsWith('.ver'));
    const metodo = contexto.switchToHttp().getRequest<Pick<Request, 'method'>>().method;
    const consulta =
      this.reflector.get<boolean>(OPERACION_DE_CONSULTA, contexto.getHandler()) === true &&
      permisos.length > 0 &&
      permisos.every((p) => p.endsWith('.ver'));
    if (derechos.modo === 'exportacion' && !exportacion)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción cancelada solo permite exportar los datos.',
      );
    if (
      derechos.modo === 'lectura' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(metodo) &&
      !exportacion &&
      !consulta
    )
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Renueva la suscripción del negocio para guardar cambios. Puedes consultar y exportar tus datos.',
      );
    if (capacidades.some((capacidad) => !derechos.capacidades.includes(capacidad)))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'Esta función no está disponible en la suscripción del negocio.',
      );
    return true;
  }
}
