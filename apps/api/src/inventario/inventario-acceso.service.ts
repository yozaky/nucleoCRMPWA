import { Injectable, NotFoundException } from '@nestjs/common';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Injectable()
export class InventarioAccesoService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
  ) {}
  async consultar() {
    await this.autorizacion.exigir('inventario.ver');
    const d = await this.derechos.vigentes();
    if (!d.capacidades.includes('inventario'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye inventario.');
    if (d.modo === 'exportacion')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar.');
  }
  async almacen(id: string) {
    const a = await this.tenant.db.almacen.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, activo: true, eliminado_en: null },
      select: { id: true },
    });
    if (!a) throw new NotFoundException();
    return a;
  }
}
