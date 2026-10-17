import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate } from '@nestjs/common';
import { TenantContext } from '../common/tenant-context.js';

/** Se invoca dentro de TenantInterceptor para comprobar membresía con RLS. */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly tenant: TenantContext) {}

  async canActivate(): Promise<boolean> {
    const { usuario_id, empresa_id, membresia_id, rol } = this.tenant.sesion;
    const ahora = new Date();
    const membresia = await this.tenant.db.membresia.findFirst({
      where: {
        id: membresia_id,
        empresa_id,
        usuario_id,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        rol: { is: { clave: rol } },
        empresa: { is: { estado: 'activa' } },
        usuario: { is: { estado: 'activo', correo_verificado_en: { not: null } } },
      },
      select: { id: true },
    });
    if (!membresia) throw new UnauthorizedException();
    return true;
  }
}
