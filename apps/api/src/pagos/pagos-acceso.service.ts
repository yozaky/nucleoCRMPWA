import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { DerechosService } from '../planes/derechos.service.js';

@Injectable()
export class PagosAccesoService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
  ) {}
  async consultar() {
    await this.autorizacion.exigir('cobranza.ver', 'clientes.ver');
    const d = await this.derechos.vigentes();
    if (!d.capacidades.includes('ventas'))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El plan no incluye ventas y cobranza.',
      );
    if (d.modo === 'exportacion')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar.');
  }
  async filtroClientes(): Promise<Prisma.ClienteWhereInput> {
    await this.consultar();
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      eliminado_en: null,
      bloqueado_en: null,
      anonimizado_en: null,
      ...(await this.autorizacion.filtroPropiedad('clientes.ver', 'responsable_id')),
    };
  }
  async filtro(): Promise<Prisma.PagoWhereInput> {
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      eliminado_en: null,
      cliente: { is: await this.filtroClientes() },
      ...(await this.autorizacion.filtroPropiedad('cobranza.ver', 'creado_por')),
    };
  }
  async filtroNotas(): Promise<Prisma.NotaVentaWhereInput> {
    return {
      empresa_id: this.tenant.sesion.empresa_id,
      estado: 'emitida',
      eliminado_en: null,
      cliente: { is: await this.filtroClientes() },
      ...(await this.autorizacion.filtroPropiedad('cobranza.ver', 'vendedor_id')),
    };
  }
  /** Revalida el padre después de esperar su bloqueo dentro de la petición. */
  async cliente(id: string, escritura = false) {
    const where = { ...(await this.filtroClientes()), id };
    const buscar = () =>
      this.tenant.db.cliente.findFirst({
        where,
        select: { id: true, nombre: true, telefono: true, saldo_cache: true },
      });
    if (!(await buscar())) throw new NotFoundException();
    const empresa = this.tenant.sesion.empresa_id;
    if (escritura)
      await this.tenant.db
        .$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR UPDATE`;
    else
      await this.tenant.db
        .$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa}::uuid AND id=${id}::uuid FOR SHARE`;
    const c = await buscar();
    if (!c) throw new NotFoundException();
    return c;
  }
}
