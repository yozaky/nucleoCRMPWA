import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type Stripe from 'stripe';
import {
  idSchema,
  periodicidadFacturacionSchema,
  type AccionFacturacion,
  type AutorizarFacturacion,
  type ConfirmacionFacturacion,
  type EstadoFacturacion,
  type OfertasFacturacion,
} from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { TenantContext } from '../common/tenant-context.js';
import type { IntentoPagoStripe, Prisma, Suscripcion } from '../generated/prisma/client.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { BandejaStripeService, type EventoStripeReclamado } from './bandeja-stripe.service.js';
import { ConfirmacionFacturacionService } from './confirmacion-facturacion.service.js';
import { OfertasFacturacionService } from './ofertas-facturacion.service.js';
import { StripeService } from './stripe.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

function referencia(valor: string | { id: string } | null | undefined) {
  return typeof valor === 'string' ? valor : valor?.id;
}

function identificadores(metadata: Stripe.Metadata | null | undefined) {
  const empresa = idSchema.safeParse(metadata?.['nucleo_empresa']);
  const intento = idSchema.safeParse(metadata?.['nucleo_intento']);
  if (empresa.success && intento.success) return { empresa_id: empresa.data, id: intento.data };
  return undefined;
}

function importeConfirmado(
  factura: Stripe.Invoice,
  linea: Stripe.InvoiceLineItem,
  oferta: Pick<IntentoPagoStripe, 'monto_centavos' | 'precio_externo'>,
) {
  return (
    factura.total === oferta.monto_centavos &&
    linea.amount === oferta.monto_centavos &&
    referencia(linea.pricing?.price_details?.price) === oferta.precio_externo &&
    !linea.parent?.subscription_item_details?.proration
  );
}

interface RenovacionStripe {
  oferta: Pick<IntentoPagoStripe, 'oferta_id' | 'plan_id' | 'precio_externo' | 'monto_centavos'> & {
    periodicidad?: 'mensual' | 'anual';
  };
  cambioId?: string;
  caducaId?: string;
}

@Injectable()
export class FacturacionService {
  private readonly logger = new Logger(FacturacionService.name);

  constructor(
    private readonly tenant: TenantContext,
    private readonly prisma: PrismaService,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
    private readonly titulares: TitularFacturacionService,
    private readonly confirmacion: ConfirmacionFacturacionService,
    private readonly ofertas: OfertasFacturacionService,
    private readonly stripe: StripeService,
    private readonly bandeja: BandejaStripeService,
  ) {}

  async estado(
    cliente: string | undefined,
    admiteCorreo = false,
    admiteOfertas = false,
    admiteModo = false,
  ): Promise<EstadoFacturacion> {
    const oferta = this.stripe.oferta;
    const titular = this.stripe.habilitado && (await this.titulares.accesoCobro(cliente));
    if (!titular) return { estado: 'no_disponible' };
    const metodo = await this.confirmacion.metodo();
    if (!metodo || (metodo === 'correo' && !admiteCorreo)) return { estado: 'no_disponible' };
    const opciones = {
      ...(metodo === 'correo' ? { confirmacion: 'correo' as const } : {}),
      ...(admiteModo && !this.stripe.esProduccion ? { modo_prueba: true as const } : {}),
    };
    const intento = await this.intentoVigente();
    if (intento && intento.titular_id !== titular.id) return { estado: 'no_disponible' };
    if (intento?.oferta_id && !admiteOfertas) return { estado: 'no_disponible' };
    if (intento?.estado === 'pagado') {
      const suscripcion = await this.tenant.db.suscripcion.findFirstOrThrow({
        where: {
          empresa_id: intento.empresa_id,
          proveedor_pago: 'stripe',
          referencia_externa: intento.suscripcion_externa,
        },
        select: { cancelar_al_final: true, plan: { select: { nombre: true } } },
      });
      return {
        estado: suscripcion.cancelar_al_final ? 'termina' : 'activa',
        ...opciones,
        ...(admiteOfertas ? { nombre_plan: suscripcion.plan.nombre } : {}),
        ...(admiteOfertas && !suscripcion.cancelar_al_final && this.stripe.portalHabilitado
          ? { puede_actualizar_tarjeta: true as const }
          : {}),
      };
    }
    if (!this.stripe.altasPermitidas) return { estado: 'no_disponible' };
    const derechos = await this.derechos.vigentes();
    if (derechos.plan.clave !== 'gratis' || derechos.modo !== 'escritura')
      return { estado: 'no_disponible' };
    const limite = Date.now() - 89 * 60_000;
    if (intento && !intento.checkout_externo && intento.creado_en.getTime() < limite)
      return { estado: 'por_confirmar', ...opciones };
    const monto =
      intento?.monto_centavos ??
      oferta?.monto_centavos ??
      (admiteOfertas ? (await this.ofertas.listar())[0]?.monto_centavos : undefined);
    if (!monto) return { estado: 'no_disponible' };
    return {
      estado: 'disponible',
      monto_centavos: monto,
      ...(intento?.oferta_id ? { oferta_id: intento.oferta_id } : {}),
      ...opciones,
    };
  }

  async listarOfertas(cliente: string | undefined): Promise<OfertasFacturacion> {
    if (
      !this.stripe.habilitado ||
      !this.stripe.altasPermitidas ||
      !(await this.titulares.accesoCobro(cliente))
    )
      return { datos: [] };
    const intento = await this.intentoVigente();
    const contrato =
      intento?.estado === 'pagado' &&
      (await this.tenant.db.suscripcion.findFirst({
        where: {
          empresa_id: intento.empresa_id,
          proveedor_pago: 'stripe',
          referencia_externa: intento.suscripcion_externa,
        },
        select: { oferta: { select: { precio_externo: true } } },
      }));
    const precioActual = contrato
      ? (contrato.oferta?.precio_externo ?? intento?.precio_externo)
      : undefined;
    return { datos: await this.ofertas.listar(precioActual) };
  }

  async autorizar(sesionId: string, entrada: AutorizarFacturacion, cliente: string | undefined) {
    const piloto = this.stripe.oferta;
    if (!this.stripe.habilitado || (!entrada.oferta_id && !piloto)) throw this.sinPermiso();
    await this.limites.bloquearEmpresa();
    const titular = await this.confirmarTitular(
      { accion: 'autorizar', oferta_id: entrada.oferta_id },
      entrada,
      sesionId,
      cliente,
    );
    this.validarAltasPermitidas();
    const db = this.tenant.db;
    const empresaId = this.tenant.sesion.empresa_id;
    const derechos = await this.derechos.vigentes();
    if (derechos.plan.clave !== 'gratis' || derechos.modo !== 'escritura') throw this.sinPermiso();
    const intento = await this.intentoVigente();
    if (intento && (intento.estado !== 'pendiente' || intento.titular_id !== titular.id))
      throw this.sinPermiso();
    if (intento && intento.oferta_id !== (entrada.oferta_id ?? null))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El negocio tiene un pago pendiente para otra oferta.',
      );
    const oferta = entrada.oferta_id
      ? await this.ofertas.contratar(entrada.oferta_id, Boolean(intento))
      : null;
    if (entrada.oferta_id && !oferta)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La oferta ya no está disponible. Vuelve a consultar los planes.',
      );
    const precio = intento ?? oferta ?? piloto;
    if (!precio) throw this.sinPermiso();
    await this.stripe.verificarPrecio(precio, oferta?.periodicidad ?? 'mensual');
    const permiso = { sesion_id: sesionId, autorizado_hasta: new Date(Date.now() + 5 * 60_000) };
    if (intento) {
      await db.intentoPagoStripe.update({ where: { id: intento.id }, data: permiso });
      return;
    }
    const planId =
      oferta?.plan_id ??
      (
        await db.plan.findUniqueOrThrow({
          where: { clave: 'inicio' },
          select: { id: true },
        })
      ).id;
    const nuevo = await db.intentoPagoStripe.create({
      data: {
        ...permiso,
        precio_externo: precio.precio_externo,
        monto_centavos: precio.monto_centavos,
        oferta_id: oferta?.id ?? null,
        empresa_id: empresaId,
        titular_id: titular.id,
        plan_id: planId,
      },
    });
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id: empresaId,
        usuario_id: this.tenant.sesion.usuario_id,
        creado_por: titular.id,
        accion: 'crear',
        entidad_tipo: 'intento_pago_stripe',
        entidad_id: nuevo.id,
      },
    });
  }

  async checkout(sesionId: string, cliente: string | undefined) {
    if (!this.stripe.habilitado) throw this.sinPermiso();
    await this.limites.bloquearEmpresa();
    const titular = await this.titulares.accesoCobro(cliente);
    const intento = await this.intentoVigente();
    if (
      !titular ||
      !intento ||
      intento.estado !== 'pendiente' ||
      intento.titular_id !== titular.id ||
      intento.sesion_id !== sesionId ||
      intento.autorizado_hasta.getTime() <= Date.now()
    )
      throw this.sinPermiso();
    this.validarAltasPermitidas();
    const checkout = await this.stripe.abrir(intento);
    const cambio = await this.tenant.db.intentoPagoStripe.updateMany({
      where: {
        id: intento.id,
        estado: 'pendiente',
        sesion_id: sesionId,
        autorizado_hasta: { gt: new Date() },
        OR: [{ checkout_externo: null }, { checkout_externo: checkout.id }],
      },
      data: { checkout_externo: checkout.id },
    });
    if (cambio.count !== 1) throw this.sinPermiso();
    return checkout.enlace;
  }

  async cancelarRenovacion(
    sesionId: string,
    entrada: ConfirmacionFacturacion,
    cliente: string | undefined,
  ) {
    await this.limites.bloquearEmpresa();
    const titular = await this.confirmarTitular(
      { accion: 'cancelar_renovacion' },
      entrada,
      sesionId,
      cliente,
    );
    const intento = await this.intentoVigente();
    if (
      intento?.estado !== 'pagado' ||
      intento.titular_id !== titular.id ||
      !intento.suscripcion_externa
    )
      throw this.sinPermiso();
    const db = this.tenant.db;
    const contrato = await db.suscripcion.findFirstOrThrow({
      where: {
        empresa_id: intento.empresa_id,
        referencia_externa: intento.suscripcion_externa,
        proveedor_pago: 'stripe',
      },
    });
    if (contrato.cancelar_al_final) return;
    const where = { empresa_id: intento.empresa_id, suscripcion_id: contrato.id };
    const [pendiente, anterior] = await Promise.all([
      db.cambioPlanStripe.findFirst({
        where: { ...where, estado: { in: ['preparada', 'programada'] } },
      }),
      db.cambioPlanStripe.findFirst({
        where: { ...where, estado: 'aplicada' },
        orderBy: { efectivo_en: 'desc' },
      }),
    ]);
    await this.stripe.cancelarRenovacion(intento, contrato.periodo_actual_fin, pendiente, anterior);
    await db.suscripcion.update({ where: { id: contrato.id }, data: { cancelar_al_final: true } });
    if (pendiente)
      await db.cambioPlanStripe.update({
        where: { id: pendiente.id },
        data: { estado: 'cancelada' },
      });
  }

  async portal(sesionId: string, entrada: ConfirmacionFacturacion, cliente: string | undefined) {
    if (!this.stripe.portalHabilitado)
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'La actualización de tarjeta no está disponible.',
      );
    await this.limites.bloquearEmpresa();
    const titular = await this.confirmarTitular(
      { accion: 'actualizar_tarjeta' },
      entrada,
      sesionId,
      cliente,
    );
    const intento = await this.intentoVigente();
    if (
      intento?.estado !== 'pagado' ||
      intento.titular_id !== titular.id ||
      !intento.suscripcion_externa ||
      !intento.cliente_externo
    )
      throw this.sinPermiso();
    const contrato = await this.contratoDeRenovacion(
      this.tenant.db,
      intento,
      intento.suscripcion_externa,
      intento.cliente_externo,
    );
    if (contrato.cancelar_al_final) throw this.sinPermiso();
    return this.stripe.portal(intento);
  }

  async evento(cuerpo: unknown, firma: string | undefined) {
    const evento = this.stripe.verificar(cuerpo, firma);
    if (
      evento.type === 'customer.updated' &&
      !Object.hasOwn(
        evento.data.previous_attributes?.invoice_settings ?? {},
        'default_payment_method',
      )
    )
      return;
    if (
      evento.type !== 'invoice.payment_succeeded' &&
      evento.type !== 'invoice.payment_failed' &&
      evento.type !== 'checkout.session.expired' &&
      evento.type !== 'customer.subscription.deleted' &&
      evento.type !== 'customer.subscription.updated' &&
      evento.type !== 'customer.updated' &&
      evento.type !== 'charge.refunded' &&
      evento.type !== 'refund.created' &&
      evento.type !== 'refund.updated' &&
      evento.type !== 'charge.dispute.closed'
    )
      return;
    await this.bandeja.registrar(evento.id, evento.type, evento.data?.object?.id);
  }

  async procesarBandeja(): Promise<void> {
    const limite = Date.now() + 60_000;
    for (let intento = 0; intento < 12 && Date.now() < limite; intento++) {
      const evento = await this.bandeja.reclamar();
      if (!evento) return;
      let aplicado = false;
      try {
        await this.procesarEvento(evento);
        aplicado = true;
      } catch {
        this.logger.warn('Un evento de Stripe quedó pendiente de conciliación.');
      }
      await this.bandeja.resolver(evento, aplicado);
    }
  }

  private async procesarEvento(evento: EventoStripeReclamado): Promise<void> {
    switch (evento.tipo) {
      case 'customer.updated':
        await this.actualizarTarjeta(evento.referencia);
        break;
      case 'invoice.payment_succeeded':
        await this.confirmarPago(evento.referencia);
        break;
      case 'invoice.payment_failed':
        await this.registrarFalloRenovacion(evento.referencia);
        break;
      case 'checkout.session.expired':
        await this.cerrarCheckout(await this.stripe.checkout(evento.referencia));
        break;
      case 'customer.subscription.deleted':
      case 'customer.subscription.updated':
        await this.conciliarCancelacion(await this.stripe.suscripcion(evento.referencia));
        break;
      case 'charge.refunded':
        await this.registrarReembolsoTotal(evento.referencia);
        break;
      case 'refund.created':
      case 'refund.updated': {
        const reembolso = await this.stripe.reembolso(evento.referencia);
        if (reembolso.id !== evento.referencia) throw this.pagoInconsistente();
        const cargo = referencia(reembolso.charge);
        if (cargo && reembolso.status === 'succeeded') await this.registrarReembolsoTotal(cargo);
        break;
      }
      case 'charge.dispute.closed':
        await this.registrarContracargoPerdido(evento.referencia);
        break;
    }
  }

  private async actualizarTarjeta(clienteId: string) {
    const cliente = await this.stripe.clienteTarjeta(clienteId);
    const ids = identificadores(cliente?.metadata);
    if (!ids) return;
    await this.enEmpresa(
      ids.empresa_id,
      async (db) => {
        const intento = await db.intentoPagoStripe.findFirst({
          where: { ...ids, cliente_externo: clienteId, estado: 'pagado' },
        });
        if (!intento?.suscripcion_externa) return;
        const vigente = await this.stripe.clienteTarjeta(clienteId);
        if (!vigente || !(await this.stripe.sincronizarTarjeta(intento, vigente))) return;
        const contrato = await this.contratoDeRenovacion(
          db,
          intento,
          intento.suscripcion_externa,
          clienteId,
        );
        await db.bitacoraAuditoria.create({
          data: {
            empresa_id: intento.empresa_id,
            accion: 'actualizar',
            entidad_tipo: 'suscripcion',
            entidad_id: contrato.id,
            cambios: { origen: 'stripe', motivo: 'tarjeta_actualizada' },
          },
        });
      },
      30_000,
    );
  }

  private async registrarReembolsoTotal(cargoId: string) {
    const cargo = await this.stripe.cargo(cargoId);
    if (cargo.id !== cargoId || cargo.livemode !== this.stripe.esProduccion)
      throw this.pagoInconsistente();
    if (!cargo.refunded || cargo.amount_refunded !== cargo.amount_captured) return;
    const reembolsos = await this.stripe.reembolsos(cargoId);
    const confirmados = reembolsos.data.filter((reembolso) => reembolso.status === 'succeeded');
    if (
      reembolsos.has_more !== false ||
      confirmados.some(
        (reembolso) =>
          referencia(reembolso.charge) !== cargoId ||
          reembolso.currency !== cargo.currency ||
          !Number.isSafeInteger(reembolso.amount) ||
          reembolso.amount <= 0,
      )
    )
      throw this.pagoInconsistente();
    const confirmado = confirmados.reduce((suma, reembolso) => suma + reembolso.amount, 0);
    if (confirmado !== cargo.amount_captured) return;
    await this.registrarReversion(cargo, 'reembolso_total', cargo.id, confirmado);
  }

  private async registrarContracargoPerdido(disputaId: string) {
    const disputa = await this.stripe.disputa(disputaId);
    if (disputa.livemode !== this.stripe.esProduccion || disputa.id !== disputaId)
      throw this.pagoInconsistente();
    if (disputa.status !== 'lost') return;
    const cargoId = referencia(disputa.charge);
    if (!cargoId) throw this.pagoInconsistente();
    const cargo = await this.stripe.cargo(cargoId);
    if (
      cargo.id !== cargoId ||
      disputa.currency !== cargo.currency ||
      (referencia(disputa.payment_intent) &&
        referencia(disputa.payment_intent) !== referencia(cargo.payment_intent))
    )
      throw this.pagoInconsistente();
    await this.registrarReversion(cargo, 'contracargo_perdido', disputa.id, disputa.amount);
  }

  private async registrarReversion(
    cargo: Stripe.Charge,
    tipo: 'reembolso_total' | 'contracargo_perdido',
    referencia_externa: string,
    monto_centavos: number,
  ) {
    const paymentIntent = referencia(cargo.payment_intent);
    const cliente = referencia(cargo.customer);
    if (!paymentIntent || !cliente) return;
    if (
      cargo.livemode !== this.stripe.esProduccion ||
      cargo.currency !== 'mxn' ||
      cargo.status !== 'succeeded' ||
      !cargo.captured ||
      !Number.isSafeInteger(monto_centavos) ||
      monto_centavos <= 0 ||
      monto_centavos > cargo.amount_captured
    )
      throw this.pagoInconsistente();
    const pagos = await this.stripe.pagosDeFactura(paymentIntent);
    const [pago] = pagos.data;
    if (!pago && pagos.has_more === false) return;
    if (!pago || pagos.data.length !== 1 || pagos.has_more !== false)
      throw this.pagoInconsistente();
    const facturaId = referencia(pago.invoice);
    if (
      !facturaId ||
      pago.livemode !== this.stripe.esProduccion ||
      pago.status !== 'paid' ||
      pago.currency !== cargo.currency ||
      pago.amount_paid !== cargo.amount_captured ||
      pago.payment.type !== 'payment_intent' ||
      referencia(pago.payment.payment_intent) !== paymentIntent
    )
      throw this.pagoInconsistente();
    const factura = await this.stripe.factura(facturaId);
    const detalle = factura.parent?.subscription_details;
    const ids = identificadores(detalle?.metadata);
    if (!ids) return;
    const suscripcion = referencia(detalle?.subscription);
    if (
      !suscripcion ||
      factura.id !== facturaId ||
      factura.livemode !== this.stripe.esProduccion ||
      factura.status !== 'paid' ||
      factura.currency !== cargo.currency ||
      factura.amount_paid !== cargo.amount_captured ||
      referencia(factura.customer) !== cliente
    )
      throw this.pagoInconsistente();

    await this.enEmpresa(ids.empresa_id, async (db) => {
      const intento = await db.intentoPagoStripe.findFirst({
        where: { ...ids, ...this.ofertas.filtroIntento },
      });
      if (!intento || intento.estado === 'pendiente')
        throw new ServiceUnavailableException('El cobro original está por conciliarse.');
      if (intento.suscripcion_externa !== suscripcion || intento.cliente_externo !== cliente)
        throw this.pagoInconsistente();
      const cobro = await db.cobroSuscripcion.findFirst({
        where: {
          empresa_id: ids.empresa_id,
          proveedor: 'stripe',
          referencia_externa: facturaId,
          estado: 'pagado',
          moneda: 'MXN',
          suscripcion: { referencia_externa: suscripcion, proveedor_pago: 'stripe' },
        },
      });
      if (!cobro) throw new ServiceUnavailableException('El cobro original está por conciliarse.');
      if (!cobro.monto.mul(100).eq(cargo.amount_captured)) throw this.pagoInconsistente();

      const clave = { empresa_id: ids.empresa_id, tipo, referencia_externa };
      const registrada = await db.reversionCobroStripe.findUnique({
        where: { empresa_id_tipo_referencia_externa: clave },
        select: { id: true },
      });
      if (registrada) return;
      const reversion = await db.reversionCobroStripe.create({
        data: { ...clave, cobro_id: cobro.id, cargo_externo: cargo.id, monto_centavos },
        select: { id: true },
      });
      await db.bitacoraAuditoria.create({
        data: {
          empresa_id: ids.empresa_id,
          accion: 'crear',
          entidad_tipo: 'reversion_cobro_stripe',
          entidad_id: reversion.id,
          cambios: { tipo, cobro_id: cobro.id, monto_centavos },
        },
      });
      const titular = await db.titularFacturacion.findUnique({
        where: { empresa_id: ids.empresa_id },
        select: { titular_id: true },
      });
      await this.avisarTitular(
        db,
        { empresa_id: ids.empresa_id, titular_id: titular?.titular_id ?? intento.titular_id },
        tipo === 'reembolso_total' ? 'Reembolso en revisión' : 'Contracargo en revisión',
        'Núcleo revisará el cobro de la suscripción. La cobertura confirmada conserva su vigencia.',
      );
    });
  }

  private async registrarFalloRenovacion(facturaId: string): Promise<void> {
    const dias = this.stripe.diasDeGracia;
    if (dias === 0) return;
    const factura = await this.stripe.factura(facturaId);
    const datosSuscripcion = factura.parent?.subscription_details;
    const ids = identificadores(datosSuscripcion?.metadata);
    const suscripcion = referencia(datosSuscripcion?.subscription);
    const cliente = referencia(factura.customer);
    const [linea] = factura.lines.data;
    if (
      !ids ||
      !suscripcion ||
      !cliente ||
      factura.livemode !== this.stripe.esProduccion ||
      factura.id !== facturaId ||
      factura.status !== 'open' ||
      !factura.attempted ||
      factura.amount_remaining <= 0 ||
      factura.currency !== 'mxn' ||
      (factura.billing_reason !== 'subscription_cycle' &&
        factura.billing_reason !== 'subscription_update') ||
      factura.collection_method !== 'charge_automatically' ||
      !linea ||
      factura.lines.data.length !== 1 ||
      factura.lines.has_more ||
      linea.quantity !== 1 ||
      linea.period.end <= linea.period.start ||
      linea.period.start > Date.now() / 1000 + 300
    )
      return;

    const remota = await this.stripe.suscripcion(suscripcion);
    if (
      remota.livemode !== this.stripe.esProduccion ||
      remota.id !== suscripcion ||
      referencia(remota.customer) !== cliente ||
      remota.cancel_at_period_end ||
      (remota.status !== 'past_due' &&
        remota.status !== 'unpaid' &&
        !(remota.status === 'active' && factura.billing_reason === 'subscription_update'))
    )
      return;

    const fin = new Date(linea.period.start * 1000);
    const gracia = new Date(fin.getTime() + dias * 86_400_000);
    if (gracia.getTime() <= Date.now()) return;

    await this.enEmpresa(ids.empresa_id, async (db) => {
      const intento = await db.intentoPagoStripe.findFirst({
        where: { ...ids, ...this.ofertas.filtroIntento },
      });
      if (intento?.estado === 'pendiente')
        throw new ServiceUnavailableException('El alta de la suscripción está por confirmarse.');
      if (
        intento?.estado !== 'pagado' ||
        intento.suscripcion_externa !== suscripcion ||
        intento.cliente_externo !== cliente
      )
        return;
      const contrato = await db.suscripcion.findFirst({
        where: {
          empresa_id: ids.empresa_id,
          proveedor_pago: 'stripe',
          referencia_externa: suscripcion,
          periodo_actual_fin: fin,
          gracia_hasta: null,
          cancelar_al_final: false,
          eliminado_en: null,
          estado: 'activa',
        },
      });
      if (!contrato) return;
      const renovacion = await this.ofertaDeRenovacion(db, intento, contrato, factura, fin);
      if (!renovacion || !importeConfirmado(factura, linea, renovacion.oferta)) return;
      await db.suscripcion.update({ where: { id: contrato.id }, data: { gracia_hasta: gracia } });
      await db.bitacoraAuditoria.create({
        data: {
          empresa_id: ids.empresa_id,
          accion: 'actualizar',
          entidad_tipo: 'suscripcion',
          entidad_id: contrato.id,
          cambios: {
            origen: 'stripe',
            motivo: 'renovacion_fallida',
            gracia_hasta: gracia.toISOString(),
          },
        },
      });
      await this.avisarTitular(
        db,
        intento,
        'Renovación pendiente',
        'Stripe no pudo cobrar la renovación. Consulta la vigencia en Plan y uso.',
      );
    });
  }

  private async confirmarPago(facturaId: string) {
    const factura = await this.stripe.factura(facturaId);
    const ids = identificadores(factura.parent?.subscription_details?.metadata);
    if (!ids) return;
    const suscripcion = referencia(factura.parent?.subscription_details?.subscription);
    const cliente = referencia(factura.customer);
    const inicial = factura.billing_reason === 'subscription_create';
    const [linea] = factura.lines.data;
    if (
      factura.livemode !== this.stripe.esProduccion ||
      factura.status !== 'paid' ||
      factura.currency !== 'mxn' ||
      factura.collection_method !== 'charge_automatically' ||
      factura.id !== facturaId ||
      !suscripcion ||
      !cliente ||
      (!inicial &&
        factura.billing_reason !== 'subscription_cycle' &&
        factura.billing_reason !== 'subscription_update') ||
      !linea ||
      factura.lines.data.length !== 1 ||
      factura.lines.has_more ||
      linea.quantity !== 1 ||
      linea.period.end <= linea.period.start ||
      linea.period.start > Date.now() / 1000 + 300
    )
      throw this.pagoInconsistente();

    const checkout = inicial ? await this.stripe.checkoutPagado(suscripcion) : null;
    const remota = inicial ? await this.stripe.suscripcion(suscripcion) : null;
    await this.enEmpresa(ids.empresa_id, async (db) => {
      const intento = await db.intentoPagoStripe.findFirst({
        where: { ...ids, ...this.ofertas.filtroIntento },
        include: { oferta: { select: { periodicidad: true } } },
      });
      if (!intento) throw this.pagoInconsistente();
      const where = {
        empresa_id: intento.empresa_id,
        proveedor: 'stripe',
        referencia_externa: factura.id,
      };
      if (await db.cobroSuscripcion.findFirst({ where, select: { id: true } })) return;
      const inicio = new Date(linea.period.start * 1000);
      const fin = new Date(linea.period.end * 1000);
      const contratoVigente = inicial
        ? null
        : await this.contratoDeRenovacion(db, intento, suscripcion, cliente);
      const renovacion =
        contratoVigente &&
        (await this.ofertaDeRenovacion(db, intento, contratoVigente, factura, inicio));
      const oferta = inicial ? intento : renovacion?.oferta;
      if (
        !oferta ||
        factura.amount_paid !== oferta.monto_centavos ||
        !importeConfirmado(factura, linea, oferta)
      )
        throw this.pagoInconsistente();

      let contrato: string;
      if (checkout && remota) {
        contrato = await this.alta(
          db,
          intento,
          checkout,
          remota,
          factura.id,
          cliente,
          fin,
          periodicidadFacturacionSchema.parse(intento.oferta?.periodicidad ?? 'mensual'),
        );
      } else {
        if (!contratoVigente || !renovacion) throw this.pagoInconsistente();
        contrato = contratoVigente.id;
        await this.renovar(db, intento, contratoVigente, fin, renovacion);
      }
      const cobro = await db.cobroSuscripcion.create({
        data: {
          ...where,
          suscripcion_id: contrato,
          oferta_id: oferta.oferta_id,
          monto: `${Math.floor(oferta.monto_centavos / 100)}.${String(oferta.monto_centavos % 100).padStart(2, '0')}`,
          moneda: 'MXN',
          estado: 'pagado',
          periodo_inicio: inicio,
          periodo_fin: fin,
          pagado_en: new Date((factura.status_transitions.paid_at ?? factura.created) * 1000),
        },
      });
      await db.bitacoraAuditoria.create({
        data: {
          empresa_id: intento.empresa_id,
          accion: inicial || renovacion?.cambioId ? 'cambio_plan' : 'actualizar',
          entidad_tipo: 'suscripcion',
          entidad_id: contrato,
          cambios: {
            cobro_id: cobro.id,
            periodo_fin: fin.toISOString(),
            origen: 'stripe',
            ...(renovacion?.cambioId
              ? { cambio_id: renovacion.cambioId, oferta_id: oferta.oferta_id }
              : {}),
          },
        },
      });
    });
  }

  private async alta(
    db: Prisma.TransactionClient,
    intento: IntentoPagoStripe,
    checkout: Stripe.Checkout.Session,
    remota: Stripe.Subscription,
    factura: string,
    cliente: string,
    fin: Date,
    periodicidad: 'mensual' | 'anual',
  ) {
    const ids = identificadores(checkout.metadata);
    if (
      intento.estado !== 'pendiente' ||
      checkout.livemode !== this.stripe.esProduccion ||
      checkout.mode !== 'subscription' ||
      checkout.status !== 'complete' ||
      checkout.payment_status !== 'paid' ||
      checkout.currency !== 'mxn' ||
      checkout.amount_total !== intento.monto_centavos ||
      checkout.client_reference_id !== intento.id ||
      ids?.id !== intento.id ||
      ids.empresa_id !== intento.empresa_id ||
      remota.livemode !== this.stripe.esProduccion ||
      referencia(checkout.subscription) !== remota.id ||
      referencia(remota.customer) !== cliente ||
      referencia(checkout.customer) !== cliente ||
      referencia(checkout.invoice) !== factura ||
      (intento.checkout_externo !== null && intento.checkout_externo !== checkout.id)
    )
      throw this.pagoInconsistente();
    const derechos = await this.derechos.enTransaccion(db, intento.empresa_id);
    if (derechos.plan.clave !== 'gratis' || derechos.modo !== 'escritura')
      throw this.pagoInconsistente();
    const contrato = await db.suscripcion.create({
      data: {
        empresa_id: intento.empresa_id,
        plan_id: intento.plan_id,
        oferta_id: intento.oferta_id,
        periodicidad,
        proveedor_pago: 'stripe',
        referencia_externa: remota.id,
        creado_por: intento.titular_id,
        periodo_actual_fin: fin,
        cancelar_al_final: remota.cancel_at_period_end || remota.status === 'canceled',
      },
    });
    await db.intentoPagoStripe.update({
      where: { id: intento.id },
      data: {
        estado: remota.status === 'canceled' ? 'cerrado' : 'pagado',
        checkout_externo: checkout.id,
        suscripcion_externa: remota.id,
        cliente_externo: cliente,
      },
    });
    return contrato.id;
  }

  private async contratoDeRenovacion(
    db: Prisma.TransactionClient,
    intento: IntentoPagoStripe,
    suscripcion: string,
    cliente: string,
  ) {
    if (!intento.suscripcion_externa)
      throw new ServiceUnavailableException('El alta de la suscripción está por confirmarse.');
    if (intento.suscripcion_externa !== suscripcion || intento.cliente_externo !== cliente)
      throw this.pagoInconsistente();
    return db.suscripcion.findFirstOrThrow({
      where: {
        empresa_id: intento.empresa_id,
        proveedor_pago: 'stripe',
        referencia_externa: suscripcion,
      },
    });
  }

  private async ofertaDeRenovacion(
    db: Prisma.TransactionClient,
    intento: IntentoPagoStripe,
    contrato: Suscripcion,
    factura: Stripe.Invoice,
    inicio: Date,
  ): Promise<RenovacionStripe | null> {
    const cambios = await db.cambioPlanStripe.findMany({
      where: {
        empresa_id: intento.empresa_id,
        suscripcion_id: contrato.id,
        efectivo_en: { lte: inicio },
        estado: { in: ['preparada', 'programada', 'aplicada'] },
      },
      orderBy: [{ efectivo_en: 'desc' }, { creado_en: 'desc' }],
      take: 2,
      include: { oferta: true },
    });
    const referencia = factura.parent?.subscription_details?.metadata?.['nucleo_cambio'];
    const pendiente = cambios.find((cambio) => cambio.estado !== 'aplicada');
    const aplicada = cambios.find((cambio) => cambio.estado === 'aplicada');
    if (pendiente?.estado === 'programada' && pendiente.id !== referencia) return null;
    const confirmada = pendiente?.id === referencia && pendiente ? pendiente : aplicada;
    if (referencia !== confirmada?.id) return null;
    if (
      factura.billing_reason === 'subscription_update' &&
      confirmada?.efectivo_en.getTime() !== inicio.getTime()
    )
      return null;

    const vigente = confirmada?.oferta;
    return {
      oferta: vigente
        ? {
            oferta_id: vigente.id,
            plan_id: vigente.plan_id,
            monto_centavos: vigente.monto_centavos,
            precio_externo: vigente.precio_externo,
            periodicidad: periodicidadFacturacionSchema.parse(vigente.periodicidad),
          }
        : intento,
      ...(confirmada && confirmada === pendiente ? { cambioId: confirmada.id } : {}),
      ...(pendiente?.estado === 'preparada' && confirmada !== pendiente
        ? { caducaId: pendiente.id }
        : {}),
    };
  }

  private async renovar(
    db: Prisma.TransactionClient,
    intento: IntentoPagoStripe,
    contrato: Suscripcion,
    fin: Date,
    { oferta, cambioId, caducaId }: RenovacionStripe,
  ) {
    if (!contrato.periodo_actual_fin || fin > contrato.periodo_actual_fin) {
      await db.suscripcion.update({
        where: { id: contrato.id },
        data: {
          periodo_actual_fin: fin,
          gracia_hasta: null,
          ...(oferta.periodicidad
            ? {
                oferta_id: oferta.oferta_id,
                plan_id: oferta.plan_id,
                periodicidad: oferta.periodicidad,
              }
            : {}),
        },
      });
      if (contrato.gracia_hasta)
        await this.avisarTitular(
          db,
          intento,
          'Renovación confirmada',
          'Consulta el nuevo periodo pagado en Plan y uso.',
        );
    }
    if (cambioId)
      await db.cambioPlanStripe.update({ where: { id: cambioId }, data: { estado: 'aplicada' } });
    if (caducaId)
      await db.cambioPlanStripe.update({ where: { id: caducaId }, data: { estado: 'caducada' } });
  }

  private async avisarTitular(
    db: Prisma.TransactionClient,
    intento: Pick<IntentoPagoStripe, 'empresa_id' | 'titular_id'>,
    titulo: string,
    cuerpo: string,
  ): Promise<void> {
    const ahora = new Date();
    const titular = await db.membresia.findFirst({
      where: {
        id: intento.titular_id,
        empresa_id: intento.empresa_id,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
        rol: { clave: 'dueno' },
        usuario: { estado: 'activo', correo_verificado_en: { not: null } },
      },
      select: { usuario_id: true },
    });
    if (titular)
      await db.notificacion.create({
        data: {
          empresa_id: intento.empresa_id,
          usuario_id: titular.usuario_id,
          tipo: 'sistema',
          titulo,
          cuerpo,
        },
      });
  }

  private async cerrarCheckout(checkout: Stripe.Checkout.Session) {
    const ids = identificadores(checkout.metadata);
    if (
      !ids ||
      checkout.livemode !== this.stripe.esProduccion ||
      checkout.status !== 'expired' ||
      checkout.mode !== 'subscription' ||
      checkout.client_reference_id !== ids.id
    )
      return;
    await this.enEmpresa(ids.empresa_id, async (db) => {
      await db.intentoPagoStripe.updateMany({
        where: {
          ...ids,
          estado: 'pendiente',
          OR: [{ checkout_externo: null }, { checkout_externo: checkout.id }],
        },
        data: { estado: 'cerrado', checkout_externo: checkout.id },
      });
    });
  }

  private async conciliarCancelacion(remota: Stripe.Subscription) {
    const ids = identificadores(remota.metadata);
    if (!ids) return;
    if (remota.livemode !== this.stripe.esProduccion) throw this.pagoInconsistente();
    await this.enEmpresa(ids.empresa_id, async (db) => {
      const intento = await db.intentoPagoStripe.findFirst({
        where: { ...ids, estado: 'pagado', suscripcion_externa: remota.id },
      });
      if (!intento) return;
      const confirmarFin = remota.cancel_at_period_end || remota.status === 'canceled';
      if (confirmarFin) {
        await db.suscripcion.updateMany({
          where: {
            empresa_id: ids.empresa_id,
            proveedor_pago: 'stripe',
            referencia_externa: remota.id,
            cancelar_al_final: false,
          },
          data: { cancelar_al_final: true },
        });
      }
      if (remota.status === 'canceled') {
        await db.intentoPagoStripe.update({ where: { id: ids.id }, data: { estado: 'cerrado' } });
      }
    });
  }

  private async confirmarTitular(
    accion: AccionFacturacion,
    entrada: ConfirmacionFacturacion,
    sesionId: string,
    cliente: string | undefined,
  ) {
    const titular = this.stripe.habilitado && (await this.titulares.accesoCobro(cliente));
    if (!titular) throw this.sinPermiso();
    await this.confirmacion.comprobar(accion, entrada, sesionId);
    return titular;
  }

  private intentoVigente() {
    return this.tenant.db.intentoPagoStripe.findFirst({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        estado: { not: 'cerrado' },
        ...this.ofertas.filtroIntento,
      },
    });
  }

  private enEmpresa<T>(
    empresaId: string,
    trabajo: (db: Prisma.TransactionClient) => Promise<T>,
    timeout = 5000,
  ) {
    return this.prisma.cliente.$transaction(
      async (db) => {
        await fijarSesionUtc(db);
        await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresaId}, true)`;
        await this.limites.bloquearEnTransaccion(db, empresaId);
        return trabajo(db);
      },
      { timeout },
    );
  }

  private sinPermiso() {
    return new ProblemException(
      403,
      'SIN_PERMISO',
      'Confirma tu contraseña como Dueño titular del negocio.',
    );
  }

  private validarAltasPermitidas(): void {
    if (!this.stripe.altasPermitidas)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Las altas de suscripción están pausadas. Vuelve a consultar más tarde.',
      );
  }

  private pagoInconsistente() {
    return new ProblemException(409, 'ESTADO_INVALIDO', 'El cobro requiere conciliación.');
  }
}
