import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, from, lastValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import { CLAVE_TRANSACCION_MS } from './transaccion-lenta.decorator.js';
import { SESION_AUTENTICADA, TenantContext } from './tenant-context.js';
import type { PeticionConSesion } from './tenant-context.js';
import { CupoUsuariosGratisService } from '../planes/cupo-usuarios-gratis.service.js';

@Injectable()
export class TenantInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(
    private readonly tenant: TenantContext,
    private readonly reflector: Reflector,
    private readonly cupoGratis: CupoUsuariosGratisService,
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
    const responder = () => lastValueFrom(siguiente.handle(), { defaultValue: undefined });
    return defer(() =>
      from(
        (async () => {
          const resultado = await this.tenant.ejecutar(
            sesion,
            async () => {
              if (await this.cupoGratis.conciliar(this.tenant.db, sesion.empresa_id))
                return { conciliado: true } as const;
              return { conciliado: false, respuesta: await responder() } as const;
            },
            { timeoutMs },
          );
          // La suspensión se confirma antes de validar la sesión. Un 401 no la revierte.
          return resultado.conciliado
            ? this.tenant.ejecutar(sesion, responder, { timeoutMs })
            : resultado.respuesta;
        })(),
      ),
    );
  }
}
