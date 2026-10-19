import { Injectable, NotFoundException } from '@nestjs/common';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { seleccionEtiquetaPublica } from './etiqueta-respuesta.js';

@Injectable()
export class EtiquetaReglasService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly clientes: ClienteReglasService,
  ) {}

  async autorizarConsulta(): Promise<void> {
    await this.autorizacion.exigir('clientes.ver');
    if (this.tenant.sesion.rol === 'caja_almacen')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Tu rol permite consultar nombre, teléfono y saldo del cliente.',
      );
  }

  async autorizarCatalogo(): Promise<void> {
    // El catálogo es compartido; modificarlo afecta también clientes fuera del alcance propio.
    if ((await this.clientes.autorizarEscritura()) !== 'todos')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Pide a quien administra el negocio que cambie el catálogo de etiquetas.',
      );
  }

  /** Recuperar solo después de autorizar catálogo o comprobar el cliente de la relación. */
  async buscarVigente(id: string) {
    const fila = await this.tenant.db.etiqueta.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
      select: seleccionEtiquetaPublica,
    });
    if (!fila) throw new NotFoundException();
    return fila;
  }

  async bloquearVigente(id: string) {
    const { empresa_id } = this.tenant.sesion;
    await this.tenant.db.$queryRaw`SELECT id FROM etiqueta
      WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid AND eliminado_en IS NULL FOR UPDATE`;
    return this.buscarVigente(id);
  }
}
