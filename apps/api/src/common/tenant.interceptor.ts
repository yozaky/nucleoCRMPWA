import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, from, lastValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { CLAVE_TRANSACCION_MS } from './transaccion-lenta.decorator.js';
import { SESION_AUTENTICADA, TenantContext } from './tenant-context.js';
import type { PeticionConSesion } from './tenant-context.js';

@Injectable()
export class TenantInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(
    private readonly tenant: TenantContext,
    private readonly reflector: Reflector,
  ) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    const sesion = peticion[SESION_AUTENTICADA];
    if (sesion === undefined) return siguiente.handle();
    const timeoutMs = this.reflector.getAllAndOverride<number | undefined>(CLAVE_TRANSACCION_MS, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    // No lee empresa del cuerpo, parámetros ni cabeceras; espera el resultado antes de COMMIT.
    return defer(() =>
      from(
        this.tenant.ejecutar(
          sesion,
          () => lastValueFrom(siguiente.handle(), { defaultValue: undefined }),
          { timeoutMs },
        ),
      ),
    );
  }
}
