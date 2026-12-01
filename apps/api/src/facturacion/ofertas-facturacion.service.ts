import { Injectable } from '@nestjs/common';
import { ofertaFacturacionSchema, periodicidadFacturacionSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import type { Prisma } from '../generated/prisma/client.js';

@Injectable()
export class OfertasFacturacionService {
  constructor(private readonly tenant: TenantContext) {}

  async listar(precioActual?: string) {
    const filas = await this.tenant.db.ofertaSuscripcion.findMany({
      where: {
        ...this.seleccion(false),
        ...(precioActual ? { precio_externo: { not: precioActual } } : {}),
      },
      orderBy: [{ plan: { orden: 'asc' } }, { periodicidad: 'desc' }],
      select: {
        id: true,
        version: true,
        periodicidad: true,
        moneda: true,
        importe_base_centavos: true,
        impuesto_centavos: true,
        monto_centavos: true,
        plan: { select: { clave: true, nombre: true } },
      },
    });
    return filas.map(({ plan, ...oferta }) =>
      ofertaFacturacionSchema.parse({ ...oferta, plan: plan.clave, nombre: plan.nombre }),
    );
  }

  async contratar(id: string, reservada: boolean) {
    const oferta = await this.tenant.db.ofertaSuscripcion.findFirst({
      where: { id, ...this.seleccion(reservada) },
      select: {
        id: true,
        plan_id: true,
        periodicidad: true,
        precio_externo: true,
        monto_centavos: true,
      },
    });
    return (
      oferta && {
        ...oferta,
        periodicidad: periodicidadFacturacionSchema.parse(oferta.periodicidad),
      }
    );
  }

  private seleccion(reservada: boolean): Prisma.OfertaSuscripcionWhereInput {
    const ahora = new Date();
    return {
      proveedor: 'stripe',
      entorno: 'prueba',
      moneda: 'MXN',
      plan: { clave: { not: 'gratis' }, ...(reservada ? {} : { visible: true }) },
      ...(reservada
        ? {}
        : {
            vigente_desde: { lte: ahora },
            OR: [{ vigente_hasta: null }, { vigente_hasta: { gt: ahora } }],
          }),
    };
  }
}
