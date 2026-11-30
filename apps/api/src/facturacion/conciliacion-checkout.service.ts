import { Injectable } from '@nestjs/common';
import type { ConciliarCheckout } from 'shared';
import { OperadorPlanesGuard } from '../admin/admin.guard.js';
import type { DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { LimitesService } from '../planes/limites.service.js';
import { StripeService } from './stripe.service.js';

@Injectable()
export class ConciliacionCheckoutService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly operadores: OperadorPlanesGuard,
    private readonly limites: LimitesService,
    private readonly stripe: StripeService,
  ) {}

  async cerrar(entrada: ConciliarCheckout, datos: DatosAuditoria) {
    const operador = this.tenant.sesion;
    this.operadores.exigir(operador.usuario_id);
    const db = this.tenant.db;
    const { empresa_id, intento_id, motivo } = entrada;
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
    await this.limites.bloquearEnTransaccion(db, empresa_id);
    const intento = await db.intentoPagoStripe.findFirst({ where: { empresa_id, id: intento_id } });
    if (!intento)
      throw new ProblemException(404, 'NO_ENCONTRADO', 'El intento de pago no está disponible.');
    if (intento.estado !== 'pendiente')
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El intento ya tiene una conciliación.');
    const prueba = await this.stripe.confirmarCheckoutSinCobro(intento);
    await db.intentoPagoStripe.update({
      where: { id: intento.id },
      data: {
        estado: 'cerrado',
        autorizado_hasta: new Date(0),
        checkout_externo: prueba.checkout_externo,
      },
    });
    const mismaEmpresa = operador.empresa_id === empresa_id;
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id,
        usuario_id: mismaEmpresa ? operador.usuario_id : null,
        creado_por: mismaEmpresa ? operador.membresia_id : null,
        accion: 'actualizar',
        entidad_tipo: 'intento_pago_stripe',
        entidad_id: intento.id,
        ...datos,
        cambios: {
          fase: 'cierre_sin_cobro',
          evidencia: prueba.evidencia,
          motivo,
          operador_usuario_id: operador.usuario_id,
        },
      },
    });
  }
}
