import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { concatMap, defer, from, type Observable } from 'rxjs';
import { PermisosGuard } from './permisos.guard.js';

@Injectable()
export class PermisosInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(private readonly permisos: PermisosGuard) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    return defer(() => from(this.permisos.canActivate(contexto))).pipe(
      concatMap(() => siguiente.handle()),
    );
  }
}
