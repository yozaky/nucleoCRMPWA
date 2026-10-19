import { Injectable, NotFoundException } from '@nestjs/common';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteReglasService } from './cliente-reglas.service.js';

/** Comprueba el padre antes de recuperar relaciones con datos personales. */
@Injectable()
export class ClienteRelacionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly reglas: ClienteReglasService,
  ) {}

  async autorizarConsulta(cliente_id: string): Promise<void> {
    const alcance = await this.autorizacion.alcance('clientes.ver');
    if (this.tenant.sesion.rol === 'caja_almacen')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Tu rol permite consultar nombre, teléfono y saldo del cliente.',
      );
    const { empresa_id, membresia_id } = this.tenant.sesion;
    // La baja o reasignación del padre espera a que termine esta lectura.
    const filas = await this.tenant.db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid AND id=${cliente_id}::uuid
        AND eliminado_en IS NULL AND bloqueado_en IS NULL AND anonimizado_en IS NULL
        AND (${alcance === 'propios'}::boolean=false OR responsable_id=${membresia_id}::uuid)
      FOR SHARE`;
    if (!filas.length) throw new NotFoundException();
  }

  async autorizarEscritura(cliente_id: string): Promise<void> {
    // Conserva el orden usuario -> cupos -> cliente, compartido con REST y sync.
    const alcance = await this.reglas.autorizarEscritura();
    const padre = await this.reglas.recuperar(cliente_id, alcance);
    if (!padre || padre.eliminado_en || padre.bloqueado_en || padre.anonimizado_en)
      throw new NotFoundException();
  }
}
