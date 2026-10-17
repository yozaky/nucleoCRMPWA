import { applyDecorators, Injectable, SetMetadata } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, from, lastValueFrom, type Observable } from 'rxjs';
import { z } from 'zod';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { LimitesService } from './limites.service.js';

const CUENTAS_REQUERIDAS = Symbol('cuentas_requeridas');
const clavesSchema = z.array(z.enum(['usuarios', 'clientes', 'productos'])).min(1);
type LimiteRegistros = 'usuarios' | 'clientes' | 'productos';

/** Para una fila por límite; lotes y archivos usan LimitesService con el incremento verificado. */
export function CuentaContra(...claves: [LimiteRegistros, ...LimiteRegistros[]]) {
  return applyDecorators(
    Autenticado(),
    SetMetadata(CUENTAS_REQUERIDAS, clavesSchema.parse(claves)),
  );
}

@Injectable()
export class CuentaContraInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(
    private readonly reflector: Reflector,
    private readonly limites: LimitesService,
  ) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    const claves = [
      ...new Set(
        this.reflector.getAllAndMerge<LimiteRegistros[]>(CUENTAS_REQUERIDAS, [
          contexto.getClass(),
          contexto.getHandler(),
        ]) ?? [],
      ),
    ];
    if (!claves.length) return siguiente.handle();
    const revisar = (indice: number): Promise<unknown> => {
      const clave = claves[indice];
      return clave
        ? this.limites.ejecutar(clave, 1n, () => revisar(indice + 1))
        : lastValueFrom(siguiente.handle(), { defaultValue: undefined });
    };
    return defer(() => from(revisar(0)));
  }
}
