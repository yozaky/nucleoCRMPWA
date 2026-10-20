import { Injectable, NotFoundException } from '@nestjs/common';
import { tareaCrearEntradaSchema, type OperacionPush, type ResultadoSync } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { CrmAccesoService } from '../crm/crm-acceso.service.js';
import { TareasService } from '../crm/tareas.service.js';
import { datosTarea } from '../crm/tarea-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';
@Injectable()
export class TareaSyncService implements ManejadorSync {
  readonly entidad = 'tarea' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: CrmAccesoService,
    private readonly tareas: TareasService,
  ) {}
  async autorizarRepeticion(op: OperacionPush) {
    try {
      const f = await this.tareas.recuperar(op.entidad_id, true);
      if (f.eliminado_en) throw new NotFoundException();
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
    if (op.tipo !== 'tarea.crear')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Las tareas solo se agregan por sincronización.',
      );
    if (op.base_version !== null)
      throw new ProblemException(
        400,
        'VALIDACION',
        'El alta de una tarea no lleva versión de origen.',
      );
    const v = tareaCrearEntradaSchema.safeParse(op.datos);
    if (!v.success) throw new ProblemException(400, 'VALIDACION', 'Revisa los datos de la tarea.');
    await this.acceso.autorizar('crm.tareas', true);
    const existente = await this.tenant.db.tarea.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id },
      select: { id: true },
    });
    if (existente) {
      const f = await this.tareas.recuperar(op.entidad_id, true);
      if (f.eliminado_en) throw new NotFoundException();
      return this.resultado(op, datosTarea(f), true);
    }
    return this.resultado(
      op,
      await this.tareas.crear(v.data, c.auditoria, op.entidad_id, c.dispositivo_id),
      false,
    );
  }
  private resultado(
    op: OperacionPush,
    datos: ReturnType<typeof datosTarea>,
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
