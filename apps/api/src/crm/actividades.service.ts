import { Injectable } from '@nestjs/common';
import { TenantContext } from '../common/tenant-context.js';
@Injectable()
export class ActividadesService {
  constructor(private readonly tenant: TenantContext) {}
  cambioEtapa(cliente_id: string, oportunidad_id: string, anterior: string, nueva: string) {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    return this.tenant.db.actividad.create({
      data: {
        empresa_id,
        cliente_id,
        autor_id: membresia_id,
        creado_por: membresia_id,
        actualizado_por: membresia_id,
        tipo: 'cambio_etapa',
        resumen: `Cambió de ${anterior} a ${nueva}.`,
        ref_tipo: 'oportunidad',
        ref_id: oportunidad_id,
        ocurrio_en: new Date(),
      },
    });
  }
}
