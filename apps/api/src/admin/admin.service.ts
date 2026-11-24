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

    const empresaId = empresa.id;
    await this.limites.bloquearEnTransaccion(db, empresaId);
    const pagoEnCurso = await db.intentoPagoStripe.findFirst({
      where: { empresa_id: empresaId, estado: { not: 'cerrado' } },
      select: { id: true },
    });
    if (pagoEnCurso)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La suscripción está gestionada por Stripe.',
      );
    const ahora = new Date();
    const finNuevo = entrada.periodo_actual_fin ? new Date(entrada.periodo_actual_fin) : null;
    const graciaNueva = entrada.gracia_hasta ? new Date(entrada.gracia_hasta) : null;
    if (finNuevo && finNuevo <= ahora) {
      throw new ProblemException(
        400,
        'VALIDACION',
        'El fin del periodo debe ser posterior a ahora.',
      );
    }
    const suscripcionActual = await db.suscripcion.findFirst({
      where: { empresa_id: empresaId, eliminado_en: null, inicio_en: { lte: ahora } },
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
    if (
      suscripcionActual.proveedor_pago === 'stripe' &&
      suscripcionActual.periodo_actual_fin &&
      suscripcionActual.periodo_actual_fin > ahora
    ) {
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La vigencia pagada se conserva hasta el final del periodo.',
      );
    }

    const bajarAGratis = nuevoPlan.clave === 'gratis' && suscripcionActual.plan.clave !== 'gratis';
    if (bajarAGratis) await this.cupoGratis.aplicar(db, empresaId, ahora);
    else await this.cupoGratis.conciliar(db, empresaId);

    const finAnterior = suscripcionActual.periodo_actual_fin;
    const mismaCobertura =
      nuevoPlan.clave === suscripcionActual.plan.clave &&
      finNuevo?.getTime() === finAnterior?.getTime() &&
      graciaNueva?.getTime() === suscripcionActual.gracia_hasta?.getTime();
    const crearPeriodo =
      suscripcionActual.proveedor_pago === 'stripe' ||
      bajarAGratis ||
      (finNuevo !== null && !mismaCobertura) ||
      (finAnterior !== null && finAnterior <= ahora);
    const seleccion = { id: true, actualizado_en: true } as const;
    const suscripcionActualizada = crearPeriodo
      ? await db.suscripcion.create({
          data: {
            empresa_id: empresaId,
            plan_id: nuevoPlan.id,
            inicio_en: ahora,
            periodicidad: bajarAGratis ? 'mensual' : suscripcionActual.periodicidad,
            periodo_actual_fin: finNuevo,
            gracia_hasta: graciaNueva,
          },
          select: seleccion,
        })
      : await db.suscripcion.update({
          where: { id: suscripcionActual.id, empresa_id: empresaId },
          data: {
            plan_id: nuevoPlan.id,
            estado: 'activa',
            gracia_hasta: finAnterior ? suscripcionActual.gracia_hasta : null,
            cancelar_al_final: false,
            actualizado_en: ahora,
            actualizado_por: null,
            version: { increment: 1 },
          },
          select: seleccion,
        });

    const esMismaEmpresa = empresaId === sesion.empresa_id;
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id: empresaId,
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
          ...(crearPeriodo ? { suscripcion_anterior_id: suscripcionActual.id } : {}),
          ...(finNuevo ? { periodo_actual_fin: finNuevo.toISOString() } : {}),
          ...(graciaNueva ? { gracia_hasta: graciaNueva.toISOString() } : {}),
        },
        ip_truncada: datos?.ip_truncada ?? null,
        request_id: datos?.request_id ?? null,
        ocurrio_en: ahora,
      },
    });

    const derechosNuevos = await this.derechos.enTransaccion(db, empresaId);

    const respuesta: AdminCambiarPlanRespuesta = {
      empresa_id: empresaId,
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
