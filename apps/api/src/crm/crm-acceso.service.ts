import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteRelacionesService } from '../clientes/cliente-relaciones.service.js';
import { ClienteReglasService } from '../clientes/cliente-reglas.service.js';

export type PermisoCrm = 'crm.oportunidades' | 'crm.tareas' | 'clientes.editar';
@Injectable()
export class CrmAccesoService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
    private readonly relaciones: ClienteRelacionesService,
    private readonly clientes: ClienteReglasService,
  ) {}

  async autorizar(permiso: PermisoCrm, escritura = false) {
    if (escritura) {
      await this.tenant.db
        .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
      await this.limites.bloquearEmpresa();
      await this.membresias.canActivate();
    }
    await this.autorizacion.exigir(permiso, 'clientes.ver');
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.includes('crm') || !derechos.capacidades.includes('crm_avanzado'))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'Esta función requiere CRM avanzado.',
      );
    if (derechos.modo === 'exportacion' || (escritura && derechos.modo !== 'escritura'))
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite esta operación.');
    return this.autorizacion.alcance(permiso);
  }
  async dueno() {
    if (this.tenant.sesion.rol !== 'dueno')
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Solo la persona dueña puede configurar el CRM.',
      );
  }
  cliente(id: string) {
    return this.relaciones.autorizarConsulta(id);
  }
  persona(id: string | null, alcance: 'todos' | 'propios') {
    return this.clientes.responsable(id, alcance);
  }
  async etapa(id: string) {
    const { empresa_id } = this.tenant.sesion;
    const filas = await this.tenant.db.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM pipeline_etapa WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid AND eliminado_en IS NULL FOR SHARE`;
    if (!filas.length) throw new NotFoundException();
    return this.tenant.db.pipelineEtapa.findUniqueOrThrow({ where: { id, empresa_id } });
  }
}
