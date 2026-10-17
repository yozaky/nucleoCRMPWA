import { Injectable, SetMetadata } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, from, lastValueFrom, type Observable } from 'rxjs';
import { idSchema } from 'shared';
import { LimitesService } from '../planes/limites.service.js';
import { BitacoraService, datosAuditoria, type EventoAuditoria } from './bitacora.service.js';
import {
  SESION_AUTENTICADA,
  SESION_TOKEN_ID,
  TenantContext,
  type PeticionConSesion,
} from './tenant-context.js';

const EVENTO_AUDITORIA = Symbol('evento_auditoria');
interface EventoEndpoint {
  accion: EventoAuditoria['accion'];
  entidad_tipo: string;
  parametro_id?: string;
  estado_membresia?: true;
}
export function Auditar(evento: EventoEndpoint) {
  return SetMetadata(EVENTO_AUDITORIA, Object.freeze({ ...evento }));
}

@Injectable()
export class BitacoraInterceptor implements NestInterceptor<unknown, unknown> {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenant: TenantContext,
    private readonly bitacora: BitacoraService,
    private readonly limites: LimitesService,
  ) {}

  intercept(contexto: ExecutionContext, siguiente: CallHandler<unknown>): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    const evento = this.reflector.getAllAndOverride<EventoEndpoint | undefined>(EVENTO_AUDITORIA, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    const peticion = contexto.switchToHttp().getRequest<PeticionConSesion>();
    if (!evento || !peticion[SESION_AUTENTICADA]) return siguiente.handle();
    return defer(() =>
      from(
        (async () => {
          const valido = idSchema.safeParse(
            evento.parametro_id ? peticion.params[evento.parametro_id] : undefined,
          );
          const id = valido.success ? valido.data : undefined;
          if (evento.estado_membresia && id) {
            const candidata = await this.tenant.db.membresia.findFirst({
              where: { empresa_id: this.tenant.sesion.empresa_id, id },
              select: { usuario_id: true },
            });
            if (candidata) {
              // El antes se toma bajo los mismos bloqueos reentrantes que usa UsuariosService.
              await this.tenant.db
                .$queryRaw`SELECT id FROM usuario WHERE id=${candidata.usuario_id}::uuid FOR UPDATE`;
              await this.limites.bloquearEmpresa();
            }
          }
          const antes =
            evento.estado_membresia && id
              ? await this.bitacora.estadoMembresia(
                  this.tenant.db,
                  this.tenant.sesion.empresa_id,
                  id,
                )
              : null;
          // Se espera también la validación de salida Zod; cualquier error revierte cambio y evento.
          const resultado = await lastValueFrom(siguiente.handle(), { defaultValue: undefined });
          const despues =
            evento.estado_membresia && id
              ? await this.bitacora.estadoMembresia(
                  this.tenant.db,
                  this.tenant.sesion.empresa_id,
                  id,
                )
              : null;
          const sesionId = peticion[SESION_TOKEN_ID];
          const sesion = sesionId
            ? await this.tenant.db.sesion.findUnique({
                where: { id: sesionId },
                select: { dispositivo_id: true },
              })
            : null;
          await this.bitacora.registrar(
            {
              accion: antes && despues && antes.rol !== despues.rol ? 'cambio_rol' : evento.accion,
              entidad_tipo: evento.entidad_tipo,
              entidad_id: id,
              ...(evento.estado_membresia ? { cambios: { antes, despues } } : {}),
            },
            datosAuditoria(peticion),
            sesion?.dispositivo_id,
          );
          return resultado;
        })(),
      ),
    );
  }
}
