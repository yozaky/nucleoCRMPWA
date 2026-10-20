import { Injectable, NotFoundException } from '@nestjs/common';
import { etapasRespuestaSchema, type EtapasActualizar } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { CrmAccesoService } from './crm-acceso.service.js';

@Injectable()
export class PipelineService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: CrmAccesoService,
  ) {}
  async listar() {
    await this.acceso.autorizar('crm.oportunidades');
    const filas = await this.tenant.db.pipelineEtapa.findMany({
      where: { empresa_id: this.tenant.sesion.empresa_id, eliminado_en: null },
      orderBy: [{ orden: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    return etapasRespuestaSchema.parse({
      datos: filas.map((f) => ({
        ...f,
        creado_en: f.creado_en.toISOString(),
        actualizado_en: f.actualizado_en.toISOString(),
        eliminado_en: null,
      })),
    });
  }
  async actualizar(entrada: EtapasActualizar) {
    await this.acceso.autorizar('crm.oportunidades', true);
    await this.acceso.dueno();
    const { empresa_id, membresia_id } = this.tenant.sesion;
    for (const datos of [...entrada.etapas].sort((a, b) => a.id.localeCompare(b.id))) {
      const fila = await this.tenant.db.pipelineEtapa.findFirst({
        where: { id: datos.id, empresa_id, eliminado_en: null },
      });
      if (!fila) throw new NotFoundException();
      if (fila.version !== datos.version)
        throw new ProblemException(
          409,
          'VERSION_CONFLICT',
          'La etapa cambió. Actualiza el tablero antes de guardar.',
        );
      await this.tenant.db.pipelineEtapa.update({
        where: { id: fila.id, empresa_id, version: fila.version },
        data: {
          nombre: datos.nombre,
          orden: datos.orden,
          probabilidad: datos.probabilidad,
          actualizado_por: membresia_id,
        },
      });
    }
    return this.listar();
  }
}
