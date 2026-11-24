import { Injectable } from '@nestjs/common';
import {
  type AdminCambiarPlan,
  type AdminCambiarPlanRespuesta,
  adminCambiarPlanRespuestaSchema,
  PLANES,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { CupoUsuariosGratisService } from '../planes/cupo-usuarios-gratis.service.js';
import { OperadorPlanesGuard } from './admin.guard.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { DatosAuditoria } from '../common/bitacora.service.js';

@Injectable()
export class AdminService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly derechos: DerechosService,
    private readonly guard: OperadorPlanesGuard,
    private readonly limites: LimitesService,
    private readonly cupoGratis: CupoUsuariosGratisService,
  ) {}

  async cambiarPlan(
    entrada: AdminCambiarPlan,
    datos?: DatosAuditoria,
  ): Promise<AdminCambiarPlanRespuesta> {
    const sesion = this.tenant.sesion;
    this.guard.exigir(sesion.usuario_id);

    const db = this.tenant.db;
    const nuevoPlan = await db.plan.findUnique({
      where: { clave: entrada.plan_clave },
      select: { id: true, clave: true },
    });
    if (!nuevoPlan) {
      throw new ProblemException(404, 'NO_ENCONTRADO', 'El plan solicitado no existe.');
    }

    // Cambiar el contexto de RLS a la empresa destino dentro de la transacción.
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${entrada.empresa_id}, true)`;

    const empresa = await db.empresa.findFirst({
      where: { id: entrada.empresa_id, estado: 'activa' },
      select: { id: true, estado: true },
    });
    if (!empresa) {
      throw new ProblemException(404, 'NO_ENCONTRADO', 'La empresa especificada no existe.');
    }

    await this.limites.bloquearEnTransaccion(db, entrada.empresa_id);
    const ahora = new Date();
    const suscripcionActual = await db.suscripcion.findFirst({
      where: { empresa_id: entrada.empresa_id, eliminado_en: null, inicio_en: { lte: ahora } },
      orderBy: [{ inicio_en: 'desc' }, { creado_en: 'desc' }, { id: 'desc' }],
      include: {
        plan: { select: { clave: true } },
      },
    });
    if (!suscripcionActual) {
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'La empresa no cuenta con una suscripción activa.',
      );
    }

    const bajarAGratis = nuevoPlan.clave === 'gratis' && suscripcionActual.plan.clave !== 'gratis';
    if (bajarAGratis) await this.cupoGratis.aplicar(db, entrada.empresa_id, ahora);
    else await this.cupoGratis.conciliar(db, entrada.empresa_id);

    const finAnterior = suscripcionActual.periodo_actual_fin;
    const periodoTerminado = finAnterior !== null && finAnterior <= ahora;
    const seleccion = { id: true, actualizado_en: true } as const;
    const suscripcionActualizada = bajarAGratis
      ? await db.suscripcion.create({
          data: { empresa_id: entrada.empresa_id, plan_id: nuevoPlan.id, inicio_en: ahora },
          select: seleccion,
        })
      : await db.suscripcion.update({
          where: { id: suscripcionActual.id, empresa_id: entrada.empresa_id },
          data: {
            plan_id: nuevoPlan.id,
            estado: 'activa',
            ...(periodoTerminado ? { periodo_actual_fin: null } : {}),
            gracia_hasta: null,
            cancelar_al_final: false,
            actualizado_en: ahora,
            actualizado_por: null,
            version: { increment: 1 },
          },
          select: seleccion,
        });

    const esMismaEmpresa = entrada.empresa_id === sesion.empresa_id;
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id: entrada.empresa_id,
        usuario_id: esMismaEmpresa ? sesion.usuario_id : null,
        creado_por: esMismaEmpresa ? sesion.membresia_id : null,
        dispositivo_id: null,
        accion: 'cambio_plan',
        entidad_tipo: 'suscripcion',
        entidad_id: suscripcionActualizada.id,
        cambios: {
          plan_anterior: suscripcionActual.plan.clave,
          plan_nuevo: entrada.plan_clave,
          motivo: entrada.motivo,
          operador_usuario_id: sesion.usuario_id,
          ...(bajarAGratis ? { suscripcion_anterior_id: suscripcionActual.id } : {}),
          ...(periodoTerminado ? { periodo_anterior_fin: finAnterior.toISOString() } : {}),
        },
        ip_truncada: datos?.ip_truncada ?? null,
        request_id: datos?.request_id ?? null,
        ocurrio_en: ahora,
      },
    });

    const derechosNuevos = await this.derechos.enTransaccion(db, entrada.empresa_id);

    const respuesta: AdminCambiarPlanRespuesta = {
      empresa_id: entrada.empresa_id,
      suscripcion_id: suscripcionActualizada.id,
      plan_anterior: suscripcionActual.plan.clave as (typeof PLANES)[number],
      plan_nuevo: entrada.plan_clave,
      capacidades: derechosNuevos.capacidades,
      limites: derechosNuevos.limites,
      cambiado_en: suscripcionActualizada.actualizado_en.toISOString(),
    };

    return adminCambiarPlanRespuestaSchema.parse(respuesta);
  }
}
