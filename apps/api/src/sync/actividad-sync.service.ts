import { Injectable, NotFoundException } from '@nestjs/common';
import { actividadSyncCrearSchema, type OperacionPush, type ResultadoSync } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ActividadesService } from '../crm/actividades.service.js';
import { ClienteRelacionesService } from '../clientes/cliente-relaciones.service.js';
import { datosActividad } from '../crm/actividad-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';
@Injectable()
export class ActividadSyncService implements ManejadorSync {
  readonly entidad = 'actividad' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly relaciones: ClienteRelacionesService,
    private readonly actividades: ActividadesService,
  ) {}
  async autorizarRepeticion(op: OperacionPush) {
    try {
      await this.actividades.localizarManual(op.entidad_id);
    } catch (e) {
      if (e instanceof NotFoundException)
        throw new ProblemException(
          403,
          'SIN_PERMISO',
          'La respuesta anterior ya no está disponible.',
        );
      throw e;
    }
  }
  async aplicar(op: OperacionPush, c: ContextoPush): Promise<ResultadoSync> {
    if (op.tipo !== 'actividad.crear')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Las actividades solo se agregan por sincronización.',
      );
    if (op.base_version !== null)
      throw new ProblemException(
        400,
        'VALIDACION',
        'El alta de una actividad no lleva versión de origen.',
      );
    const v = actividadSyncCrearSchema.safeParse(op.datos);
    if (!v.success)
      throw new ProblemException(400, 'VALIDACION', 'Revisa los datos de la actividad.');
    const { cliente_id, ...e } = v.data;
    await this.relaciones.autorizarEscritura(cliente_id);
    const f = await this.tenant.db.actividad.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id },
    });
    if (f) {
      if (
        f.cliente_id !== cliente_id ||
        !['llamada', 'whatsapp', 'correo', 'visita'].includes(f.tipo)
      )
        throw new NotFoundException();
      return this.resultado(op, datosActividad(f), true);
    }
    return this.resultado(
      op,
      await this.actividades.crear(cliente_id, e, c.auditoria, op.entidad_id, c.dispositivo_id),
      false,
    );
  }
  private resultado(
    op: OperacionPush,
    datos: ReturnType<typeof datosActividad>,
    conflicto: boolean,
  ): ResultadoSync {
    const r = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: datos.version,
      datos,
    };
    return conflicto
      ? { ...r, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...r, estado: 'ok' };
  }
}
