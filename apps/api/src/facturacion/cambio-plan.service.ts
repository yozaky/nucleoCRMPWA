import { Injectable } from '@nestjs/common';
import {
  cambioPlanFacturacionSchema,
  periodicidadFacturacionSchema,
  type PrepararCambioPlan,
} from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LimitesService } from '../planes/limites.service.js';
import { ConfirmacionFacturacionService } from './confirmacion-facturacion.service.js';
import { OfertasFacturacionService } from './ofertas-facturacion.service.js';
import { StripeService } from './stripe.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

const datosOferta = { oferta: { include: { plan: { select: { nombre: true } } } } } as const;
type CambioConOferta = Prisma.CambioPlanStripeGetPayload<{ include: typeof datosOferta }>;

@Injectable()
export class CambioPlanService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly limites: LimitesService,
    private readonly titulares: TitularFacturacionService,
    private readonly confirmacion: ConfirmacionFacturacionService,
    private readonly ofertas: OfertasFacturacionService,
    private readonly stripe: StripeService,
  ) {}

  async estado(cliente: string | undefined) {
    const contexto = await this.contexto(cliente);
    const cambio = contexto && (await this.pendiente(contexto.contrato.id));
    return { cambio: cambio ? this.proyectar(cambio) : null };
  }

  async preparar(entrada: PrepararCambioPlan, sesionId: string, cliente: string | undefined) {
    await this.limites.bloquearEmpresa();
    const contexto = await this.contexto(cliente);
    if (!contexto)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Confirma tu identidad como titular de facturación.',
      );
    const { contrato, intento } = contexto;
    const fecha = contrato.periodo_actual_fin;
    if (contrato.cancelar_al_final || !fecha || fecha.getTime() <= Date.now())
      throw this.noDisponible(
        'El cambio requiere un periodo de Stripe pagado y renovación activa.',
      );
    await this.confirmacion.comprobar(
      { accion: 'programar_cambio', oferta_id: entrada.oferta_id },
      entrada,
      sesionId,
    );
    const pendiente = await this.pendiente(contrato.id);
    if (!pendiente && !this.stripe.altasPermitidas)
      throw this.noDisponible('Los cambios de plan están pausados. Vuelve a consultar más tarde.');
    if (
      pendiente &&
      (pendiente.oferta_id !== entrada.oferta_id ||
        pendiente.efectivo_en.getTime() !== fecha.getTime())
    )
      throw this.noDisponible('Ya hay un cambio pendiente para esta suscripción.');
    if (pendiente?.estado === 'programada') return this.proyectar(pendiente);
    const oferta = await this.ofertas.contratar(entrada.oferta_id, Boolean(pendiente));
    if (!oferta)
      throw this.noDisponible('La oferta ya no está disponible. Vuelve a consultar los planes.');
    if (
      contrato.oferta_id === oferta.id ||
      (!contrato.oferta_id && oferta.precio_externo === intento.precio_externo)
    )
      throw this.noDisponible('El negocio ya tiene esta oferta.');
    await this.stripe.verificarPrecio(oferta, oferta.periodicidad);

    const db = this.tenant.db;
    const autorizado = { sesion_id: sesionId, autorizado_hasta: new Date(Date.now() + 5 * 60_000) };
    if (pendiente) {
      const cambio = await db.cambioPlanStripe.update({
        where: { id: pendiente.id },
        data: autorizado,
        include: datosOferta,
      });
      return this.proyectar(cambio);
    }
    const sesion = this.tenant.sesion;
    const cambio = await db.cambioPlanStripe.create({
      data: {
        ...autorizado,
        empresa_id: sesion.empresa_id,
        suscripcion_id: contrato.id,
        oferta_id: oferta.id,
        creado_por: sesion.membresia_id,
        efectivo_en: fecha,
      },
      include: datosOferta,
    });
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id: sesion.empresa_id,
        usuario_id: sesion.usuario_id,
        creado_por: sesion.membresia_id,
        accion: 'crear',
        entidad_tipo: 'cambio_plan_stripe',
        entidad_id: cambio.id,
        cambios: { oferta_id: oferta.id, efectivo_en: fecha.toISOString() },
      },
    });
    return this.proyectar(cambio);
  }

  async programar(id: string, sesionId: string, cliente: string | undefined) {
    await this.limites.bloquearEmpresa();
    const contexto = await this.contexto(cliente);
    if (!contexto)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Confirma tu identidad como titular de facturación.',
      );
    const { contrato, intento } = contexto;
    const cambio = await this.pendiente(contrato.id);
    if (cambio?.id !== id || contrato.cancelar_al_final)
      throw this.noDisponible('El cambio ya no se puede programar. Vuelve a consultar el plan.');
    if (cambio.estado === 'programada') return this.proyectar(cambio);
    if (cambio.sesion_id !== sesionId || cambio.autorizado_hasta.getTime() <= Date.now())
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'Confirma nuevamente el cambio en esta sesión.',
      );
    if (contrato.periodo_actual_fin?.getTime() !== cambio.efectivo_en.getTime())
      throw this.noDisponible('El periodo pagado cambió. Vuelve a consultar el plan.');

    const db = this.tenant.db;
    const [actual, anterior] = await Promise.all([
      contrato.oferta_id
        ? db.ofertaSuscripcion.findUnique({ where: { id: contrato.oferta_id } })
        : null,
      db.cambioPlanStripe.findFirst({
        where: { empresa_id: intento.empresa_id, suscripcion_id: contrato.id, estado: 'aplicada' },
        orderBy: { efectivo_en: 'desc' },
      }),
    ]);
    const programa_externo = await this.stripe.programarCambio(
      intento,
      cambio,
      actual?.precio_externo ?? intento.precio_externo,
      anterior,
      cambio.oferta,
      periodicidadFacturacionSchema.parse(cambio.oferta.periodicidad),
    );
    const programado = await db.cambioPlanStripe.update({
      where: { id },
      data: { estado: 'programada', programa_externo },
      include: datosOferta,
    });
    const sesion = this.tenant.sesion;
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id: sesion.empresa_id,
        usuario_id: sesion.usuario_id,
        creado_por: sesion.membresia_id,
        accion: 'actualizar',
        entidad_tipo: 'cambio_plan_stripe',
        entidad_id: id,
        cambios: { estado: 'programada' },
      },
    });
    return this.proyectar(programado);
  }

  private async contexto(cliente: string | undefined) {
    const titular = this.stripe.habilitado && (await this.titulares.accesoCobro(cliente));
    if (!titular) return null;
    const db = this.tenant.db;
    const { empresa_id } = this.tenant.sesion;
    const intento = await db.intentoPagoStripe.findFirst({
      where: {
        empresa_id,
        titular_id: titular.id,
        estado: 'pagado',
        ...this.ofertas.filtroIntento,
      },
    });
    if (!intento?.suscripcion_externa) return null;
    const contrato = await db.suscripcion.findFirst({
      where: {
        empresa_id,
        proveedor_pago: 'stripe',
        referencia_externa: intento.suscripcion_externa,
      },
    });
    return contrato ? { intento, contrato } : null;
  }

  private pendiente(suscripcionId: string) {
    return this.tenant.db.cambioPlanStripe.findFirst({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        suscripcion_id: suscripcionId,
        estado: { in: ['preparada', 'programada'] },
      },
      include: datosOferta,
    });
  }

  private proyectar(cambio: CambioConOferta) {
    return cambioPlanFacturacionSchema.parse({
      id: cambio.id,
      oferta_id: cambio.oferta_id,
      nombre_plan: cambio.oferta.plan.nombre,
      monto_centavos: cambio.oferta.monto_centavos,
      periodicidad: cambio.oferta.periodicidad,
      estado: cambio.estado,
      efectivo_en: cambio.efectivo_en.toISOString(),
    });
  }

  private noDisponible(mensaje: string) {
    return new ProblemException(409, 'ESTADO_INVALIDO', mensaje);
  }
}
