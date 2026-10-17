import { Injectable } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { concatMap, defer, from, type Observable } from 'rxjs';
import { CapacidadGuard } from './capacidad.guard.js';

@Injectable()
export class CapacidadInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(private readonly capacidades: CapacidadGuard) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    return defer(() => from(this.capacidades.canActivate(contexto))).pipe(
      concatMap(() => siguiente.handle()),
    );
  }
}
