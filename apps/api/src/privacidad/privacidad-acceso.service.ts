import { Injectable } from '@nestjs/common';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Injectable()
export class PrivacidadAccesoService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
  ) {}
  async exigir(escritura = false) {
    if (escritura) {
      await this.tenant.db
        .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
      await this.limites.bloquearEmpresa();
      await this.membresias.canActivate();
    } else
      await this.tenant.db
        .$queryRaw`SELECT id FROM empresa WHERE id=${this.tenant.sesion.empresa_id}::uuid FOR SHARE`;
    await this.autorizacion.exigir('privacidad.administrar');
    const d = await this.derechos.vigentes();
    if (d.modo === 'exportacion' || (escritura && d.modo !== 'escritura'))
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Tu acceso actual no permite esta operación de privacidad.',
      );
  }
}
