import { Injectable } from '@nestjs/common';
import { configuracionCobranzaRespuestaSchema, type ConfiguracionCobranzaEntrada } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Injectable()
export class ConfiguracionCobranzaService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
    private readonly bitacora: BitacoraService,
  ) {}
  private async acceso(escritura = false) {
    if (escritura) {
      await this.tenant.db
        .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
      await this.limites.bloquearEmpresa();
      await this.membresias.canActivate();
    }
    await this.autorizacion.exigir('plan.administrar');
    const d = await this.derechos.vigentes();
    if (!d.capacidades.includes('ventas'))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El plan no incluye ventas y cobranza.',
      );
    if (d.modo === 'exportacion' || (escritura && d.modo !== 'escritura'))
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite esta operación.');
  }
  async consultar() {
    await this.acceso();
    return this.respuesta();
  }
  private async respuesta() {
    const empresa_id = this.tenant.sesion.empresa_id;
    const f = await this.tenant.db.configCobranza.findUniqueOrThrow({ where: { empresa_id } });
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: empresa_id },
      select: { zona_horaria: true },
    });
    return configuracionCobranzaRespuestaSchema.parse({
      ...f,
      creado_en: f.creado_en.toISOString(),
      actualizado_en: f.actualizado_en.toISOString(),
      eliminado_en: null,
      hora_aviso: f.hora_aviso.toISOString().slice(11, 19),
      zona_horaria: empresa.zona_horaria,
    });
  }
  async actualizar(e: ConfiguracionCobranzaEntrada, auditoria: DatosAuditoria) {
    await this.acceso(true);
    const empresa_id = this.tenant.sesion.empresa_id,
      actual = await this.tenant.db.configCobranza.findUniqueOrThrow({ where: { empresa_id } });
    if (actual.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La configuración cambió. Actualiza antes de guardar.',
      );
    await this.tenant.db.configCobranza.update({
      where: { empresa_id, version: e.version },
      data: {
        dias_recordatorio: [...e.dias_recordatorio].sort((a, b) => a - b),
        notificar_push: e.notificar_push,
        hora_aviso: new Date('1970-01-01T' + e.hora_aviso + 'Z'),
        actualizado_por: this.tenant.sesion.membresia_id,
      },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'config_cobranza', entidad_id: actual.id },
      auditoria,
    );
    return this.respuesta();
  }
}
