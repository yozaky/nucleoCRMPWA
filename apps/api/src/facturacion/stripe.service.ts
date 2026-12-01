import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { enlaceCheckoutSchema, enlacePortalStripeSchema } from 'shared';
import type { EntornoApi } from '../config/entorno.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { CambioPlanStripe, IntentoPagoStripe } from '../generated/prisma/client.js';

const VIGENCIA_CHECKOUT_SEG = 2 * 60 * 60;
const HOLGURA_CONCILIACION_SEG = 5 * 60;

export interface OfertaStripe {
  precio_externo: string;
  monto_centavos: number;
}

export interface IntentoCheckout extends OfertaStripe {
  id: string;
  empresa_id: string;
  checkout_externo: string | null;
  creado_en: Date;
}

type CambioStripe = Pick<CambioPlanStripe, 'id' | 'efectivo_en' | 'programa_externo'>;

function referencia<T extends { id: string }>(valor: string | T | null | undefined) {
  return typeof valor === 'string' ? valor : valor?.id;
}

@Injectable()
export class StripeService {
  private readonly api: Stripe | undefined;
  readonly oferta: OfertaStripe | undefined;
  readonly esProduccion: boolean;

  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {
    const clave = entorno.get('STRIPE_API_KEY', { infer: true });
    const precio = entorno.get('STRIPE_INICIO_PRECIO_ID', { infer: true });
    const monto = entorno.get('STRIPE_INICIO_MONTO_CENTAVOS', { infer: true });
    const modo = entorno.get('STRIPE_MODO', { infer: true });
    const servidorProduccion = entorno.get('NODE_ENV', { infer: true }) === 'production';
    this.esProduccion = modo ? modo === 'produccion' : servidorProduccion;
    if (clave) this.api = new Stripe(clave, { timeout: 5000, maxNetworkRetries: 0 });
    if (precio && monto) this.oferta = { precio_externo: precio, monto_centavos: Number(monto) };
  }

  private get stripe(): Stripe {
    if (!this.api) throw new ProblemException(404, 'NO_ENCONTRADO', 'El pago no está disponible.');
    return this.api;
  }

  get habilitado(): boolean {
    return this.api !== undefined;
  }

  get altasPermitidas(): boolean {
    const servidorProduccion = this.entorno.get('NODE_ENV', { infer: true }) === 'production';
    return (
      this.entorno.get('STRIPE_NUEVAS_ALTAS', { infer: true }) ??
      !(this.esProduccion || servidorProduccion)
    );
  }

  get diasDeGracia(): number {
    return this.entorno.get('STRIPE_GRACIA_DIAS', { infer: true }) ?? 7;
  }

  get portalHabilitado(): boolean {
    return Boolean(this.habilitado && this.entorno.get('STRIPE_PORTAL_CONFIG_ID', { infer: true }));
  }

  async portal(intento: IntentoPagoStripe) {
    const id = this.entorno.get('STRIPE_PORTAL_CONFIG_ID', { infer: true });
    if (!id) throw this.tarjetaInconsistente();
    const remota = await this.suscripcionDelIntento(intento);
    if (
      !intento.cliente_externo ||
      remota.status === 'canceled' ||
      remota.status === 'incomplete_expired'
    )
      throw this.tarjetaInconsistente();
    const [cliente, configuracion] = await Promise.all([
      this.clienteTarjeta(intento.cliente_externo),
      this.pedir(() => this.stripe.billingPortal.configurations.retrieve(id)),
    ]);
    const f = configuracion.features;
    if (
      !cliente ||
      configuracion.id !== id ||
      configuracion.livemode !== this.esProduccion ||
      !configuracion.active ||
      !f.payment_method_update.enabled ||
      f.customer_update.enabled ||
      f.subscription_update.enabled ||
      f.subscription_cancel.enabled ||
      f.subscription_pause?.enabled ||
      configuracion.login_page.enabled
    )
      throw this.tarjetaInconsistente();
    const metadata = { nucleo_empresa: intento.empresa_id, nucleo_intento: intento.id };
    if (
      (cliente.metadata.nucleo_empresa &&
        cliente.metadata.nucleo_empresa !== metadata.nucleo_empresa) ||
      (cliente.metadata.nucleo_intento &&
        cliente.metadata.nucleo_intento !== metadata.nucleo_intento)
    )
      throw this.tarjetaInconsistente();
    if (!cliente.metadata.nucleo_empresa || !cliente.metadata.nucleo_intento) {
      const asignado = await this.pedir(() =>
        this.stripe.customers.update(cliente.id, { metadata }),
      );
      if (
        asignado.id !== cliente.id ||
        asignado.livemode !== this.esProduccion ||
        asignado.metadata.nucleo_empresa !== metadata.nucleo_empresa ||
        asignado.metadata.nucleo_intento !== metadata.nucleo_intento
      )
        throw this.tarjetaInconsistente();
    }
    const destino = new URL('/ajustes/plan', this.entorno.get('APP_ORIGIN', { infer: true })).href;
    const sesion = await this.pedir(() =>
      this.stripe.billingPortal.sessions.create({
        customer: cliente.id,
        configuration: id,
        locale: 'es-419',
        return_url: destino,
        flow_data: {
          type: 'payment_method_update',
          after_completion: { type: 'redirect', redirect: { return_url: destino } },
        },
      }),
    );
    const enlace = enlacePortalStripeSchema.safeParse({ url: sesion.url });
    if (
      sesion.livemode !== this.esProduccion ||
      sesion.customer !== cliente.id ||
      referencia(sesion.configuration) !== id ||
      !enlace.success
    )
      throw this.tarjetaInconsistente();
    return enlace.data;
  }

  async clienteTarjeta(id: string) {
    const cliente = await this.pedir(() =>
      this.stripe.customers.retrieve(id, {
        expand: ['invoice_settings.default_payment_method'],
      }),
    );
    return !cliente.deleted && cliente.id === id && cliente.livemode === this.esProduccion
      ? cliente
      : null;
  }

  async sincronizarTarjeta(intento: IntentoPagoStripe, cliente: Stripe.Customer) {
    if (
      cliente.id !== intento.cliente_externo ||
      cliente.metadata.nucleo_empresa !== intento.empresa_id ||
      cliente.metadata.nucleo_intento !== intento.id
    )
      return false;
    const tarjeta = cliente.invoice_settings.default_payment_method;
    if (
      !tarjeta ||
      typeof tarjeta === 'string' ||
      tarjeta.livemode !== this.esProduccion ||
      tarjeta.type !== 'card' ||
      referencia(tarjeta.customer) !== cliente.id
    )
      return false;
    const remota = await this.suscripcionDelIntento(intento);
    if (remota.status === 'canceled' || remota.status === 'incomplete_expired') return false;
    const idPrograma = referencia(remota.schedule);
    if (idPrograma) await this.sincronizarTarjetaPrograma(remota, idPrograma, tarjeta.id);
    if (referencia(remota.default_payment_method) === tarjeta.id) return false;
    const actualizada = await this.pedir(() =>
      this.stripe.subscriptions.update(remota.id, { default_payment_method: tarjeta.id }),
    );
    if (
      actualizada.id !== remota.id ||
      actualizada.livemode !== this.esProduccion ||
      referencia(actualizada.default_payment_method) !== tarjeta.id
    )
      throw this.tarjetaInconsistente();
    return true;
  }

  private async sincronizarTarjetaPrograma(
    remota: Stripe.Subscription,
    id: string,
    tarjeta: string,
  ) {
    const programa = await this.pedir(() => this.stripe.subscriptionSchedules.retrieve(id));
    this.comprobarPrograma(programa, remota, id);
    const vigente = programa.current_phase;
    if (
      programa.phases.some(
        (fase) =>
          vigente &&
          fase.end_date > vigente.start_date &&
          fase.default_payment_method &&
          referencia(fase.default_payment_method) !== tarjeta,
      )
    )
      throw this.tarjetaInconsistente();
    const predeterminada = referencia(programa.default_settings.default_payment_method);
    if (!predeterminada || predeterminada === tarjeta) return;
    if (
      programa.metadata?.nucleo_empresa !== remota.metadata.nucleo_empresa ||
      programa.metadata?.nucleo_intento !== remota.metadata.nucleo_intento
    )
      throw this.tarjetaInconsistente();
    const actualizado = await this.pedir(() =>
      this.stripe.subscriptionSchedules.update(id, {
        proration_behavior: 'none',
        default_settings: { default_payment_method: tarjeta },
      }),
    );
    this.comprobarPrograma(actualizado, remota, id);
    if (referencia(actualizado.default_settings.default_payment_method) !== tarjeta)
      throw this.tarjetaInconsistente();
  }

  private tarjetaInconsistente() {
    return new ProblemException(
      409,
      'ESTADO_INVALIDO',
      'La actualización de tarjeta requiere revisión.',
    );
  }

  verificar(cuerpo: unknown, firma: string | undefined) {
    const stripe = this.stripe;
    const secreto = this.entorno.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    if (!secreto || typeof firma !== 'string' || firma.length > 4096 || !Buffer.isBuffer(cuerpo))
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    try {
      const evento = stripe.webhooks.constructEvent(cuerpo, firma, secreto);
      if (evento.livemode !== this.esProduccion || evento.account) throw new Error();
      return evento;
    } catch {
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    }
  }

  async verificarPrecio(oferta: OfertaStripe, periodicidad: 'mensual' | 'anual' = 'mensual') {
    const precio = await this.pedir(() => this.stripe.prices.retrieve(oferta.precio_externo));
    if (
      precio.id !== oferta.precio_externo ||
      precio.livemode !== this.esProduccion ||
      !precio.active ||
      precio.currency !== 'mxn' ||
      precio.unit_amount !== oferta.monto_centavos ||
      precio.billing_scheme !== 'per_unit' ||
      precio.recurring?.interval !== (periodicidad === 'anual' ? 'year' : 'month') ||
      precio.recurring.interval_count !== 1 ||
      precio.recurring.usage_type !== 'licensed'
    ) {
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El precio requiere revisión.');
    }
  }

  async abrir(intento: IntentoCheckout) {
    const stripe = this.stripe;
    let checkout: Stripe.Checkout.Session;
    const referencia = intento.checkout_externo;
    if (referencia) {
      checkout = await this.checkout(referencia);
    } else {
      const expira = Math.floor(intento.creado_en.getTime() / 1000) + VIGENCIA_CHECKOUT_SEG;
      if (expira - Date.now() / 1000 < 1860) throw this.pendiente();
      const destino = new URL('/ajustes/plan', this.entorno.get('APP_ORIGIN', { infer: true }));
      const metadata = { nucleo_empresa: intento.empresa_id, nucleo_intento: intento.id };
      checkout = await this.pedir(() =>
        stripe.checkout.sessions.create(
          {
            mode: 'subscription',
            allowed_payment_method_types: ['card'],
            adaptive_pricing: { enabled: false },
            automatic_tax: { enabled: false },
            line_items: [{ price: intento.precio_externo, quantity: 1 }],
            locale: 'es-419',
            client_reference_id: intento.id,
            metadata,
            subscription_data: { metadata },
            expires_at: expira,
            success_url: `${destino.href}?pago=enviado`,
            cancel_url: `${destino.href}?pago=regreso`,
          },
          { idempotencyKey: `nucleo:checkout:${intento.id}` },
        ),
      );
    }
    if (
      checkout.livemode !== this.esProduccion ||
      checkout.client_reference_id !== intento.id ||
      checkout.mode !== 'subscription' ||
      checkout.currency !== 'mxn' ||
      checkout.amount_total !== intento.monto_centavos
    ) {
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El pago requiere revisión.');
    }
    const enlace = enlaceCheckoutSchema.safeParse({ url: checkout.url });
    if (checkout.status !== 'open' || !enlace.success) throw this.pendiente();
    return { id: checkout.id, enlace: enlace.data };
  }

  factura(id: string) {
    return this.pedir(() => this.stripe.invoices.retrieve(id));
  }

  cargo(id: string) {
    return this.pedir(() => this.stripe.charges.retrieve(id));
  }

  disputa(id: string) {
    return this.pedir(() => this.stripe.disputes.retrieve(id));
  }

  reembolso(id: string) {
    return this.pedir(() => this.stripe.refunds.retrieve(id));
  }

  reembolsos(cargo: string) {
    return this.pedir(() => this.stripe.refunds.list({ charge: cargo, limit: 100 }));
  }

  pagosDeFactura(paymentIntent: string) {
    return this.pedir(() =>
      this.stripe.invoicePayments.list({
        payment: { type: 'payment_intent', payment_intent: paymentIntent },
        status: 'paid',
        limit: 2,
      }),
    );
  }

  checkout(id: string) {
    return this.pedir(() => this.stripe.checkout.sessions.retrieve(id));
  }

  async confirmarCheckoutSinCobro(intento: IntentoCheckout) {
    const sesion = intento.checkout_externo
      ? await this.checkout(intento.checkout_externo)
      : await this.buscarCheckoutAbandonado(intento);
    if (!sesion) {
      if (intento.checkout_externo) throw this.pendiente();
      return { checkout_externo: null, evidencia: 'sin_sesion' };
    }
    if (
      sesion.livemode !== this.esProduccion ||
      (intento.checkout_externo !== null && sesion.id !== intento.checkout_externo) ||
      sesion.client_reference_id !== intento.id ||
      sesion.metadata?.['nucleo_empresa'] !== intento.empresa_id ||
      sesion.metadata['nucleo_intento'] !== intento.id ||
      sesion.mode !== 'subscription' ||
      sesion.status !== 'expired' ||
      sesion.payment_status !== 'unpaid' ||
      sesion.subscription ||
      sesion.invoice
    )
      throw this.pendiente();
    return { checkout_externo: sesion.id, evidencia: 'sesion_expirada' };
  }

  private async buscarCheckoutAbandonado(intento: IntentoCheckout) {
    const creado = Math.floor(intento.creado_en.getTime() / 1000);
    const hasta = creado + VIGENCIA_CHECKOUT_SEG + HOLGURA_CONCILIACION_SEG;
    if (Date.now() / 1000 < hasta) throw this.pendiente();
    // El precio del intento acredita que la clave pertenece a la cuenta y el modo originales.
    const precio = await this.pedir(() => this.stripe.prices.retrieve(intento.precio_externo));
    if (
      precio.id !== intento.precio_externo ||
      precio.livemode !== this.esProduccion ||
      precio.currency !== 'mxn' ||
      precio.unit_amount !== intento.monto_centavos
    )
      throw this.pendiente();
    const sesiones = await this.pedir(() =>
      this.stripe.checkout.sessions.list({
        created: { gte: creado - HOLGURA_CONCILIACION_SEG, lte: hasta },
        limit: 100,
      }),
    );
    const coincidencias = sesiones.data.filter(
      (sesion) =>
        sesion.client_reference_id === intento.id ||
        sesion.metadata?.['nucleo_intento'] === intento.id,
    );
    if (sesiones.has_more !== false || coincidencias.length > 1) throw this.pendiente();
    return coincidencias[0];
  }

  async checkoutPagado(suscripcion: string) {
    const sesiones = await this.pedir(() =>
      this.stripe.checkout.sessions.list({
        subscription: suscripcion,
        limit: 2,
      }),
    );
    const [sesion] = sesiones.data;
    if (sesion?.status !== 'complete' || sesiones.data.length !== 1 || sesiones.has_more)
      throw this.pendiente();
    return sesion;
  }

  suscripcion(id: string) {
    return this.pedir(() => this.stripe.subscriptions.retrieve(id));
  }

  async programarCambio(
    intento: IntentoPagoStripe,
    cambio: CambioStripe,
    precioActual: string,
    anterior: CambioStripe | null,
    oferta: OfertaStripe,
    periodicidad: 'mensual' | 'anual',
  ) {
    const remota = await this.suscripcionDelIntento(intento);
    const [partida] = remota.items?.data ?? [];
    const fin = cambio.efectivo_en.getTime() / 1000;
    if (
      remota.status !== 'active' ||
      remota.cancel_at_period_end ||
      remota.cancel_at ||
      fin <= Date.now() / 1000 + 60 ||
      !partida ||
      remota.items.has_more ||
      remota.items.data.length !== 1 ||
      partida.quantity !== 1 ||
      partida.price.id !== precioActual ||
      partida.current_period_end !== fin
    )
      throw this.cambioInconsistente();
    const metadata = { ...remota.metadata, nucleo_cambio: cambio.id };
    const programa = await this.programaParaCambio(remota, cambio, anterior);
    const actual = this.faseActual(programa, precioActual, fin);
    const futuras = programa.phases.filter((fase) => fase.start_date >= fin);
    if (programa.metadata?.nucleo_cambio === cambio.id) {
      this.comprobarFaseFutura(programa, fin, oferta.precio_externo, metadata);
      return programa.id;
    }
    if (futuras.length || programa.end_behavior !== 'release') throw this.cambioInconsistente();

    const actualizado = await this.pedir(() =>
      this.stripe.subscriptionSchedules.update(
        programa.id,
        {
          metadata,
          end_behavior: 'release',
          proration_behavior: 'none',
          phases: [
            {
              start_date: actual.start_date,
              end_date: fin,
              items: [{ price: precioActual, quantity: 1 }],
              proration_behavior: 'none',
            },
            {
              start_date: fin,
              billing_cycle_anchor: 'phase_start',
              duration: {
                interval: periodicidad === 'anual' ? 'year' : 'month',
                interval_count: 1,
              },
              items: [{ price: oferta.precio_externo, quantity: 1 }],
              proration_behavior: 'none',
              metadata,
            },
          ],
        },
        { idempotencyKey: `nucleo:cambio:fases:${cambio.id}` },
      ),
    );
    this.comprobarPrograma(actualizado, remota, programa.id);
    this.faseActual(actualizado, precioActual, fin);
    this.comprobarFaseFutura(actualizado, fin, oferta.precio_externo, metadata);
    return actualizado.id;
  }

  async cancelarRenovacion(
    intento: IntentoPagoStripe,
    fin: Date | null,
    pendiente: CambioStripe | null,
    anterior: CambioStripe | null,
  ) {
    const remota = await this.suscripcionDelIntento(intento);
    const idPrograma = referencia(remota.schedule);
    if (!idPrograma) {
      const cancelada = await this.pedir(() =>
        this.stripe.subscriptions.update(remota.id, { cancel_at_period_end: true }),
      );
      if (
        cancelada.id !== remota.id ||
        cancelada.livemode !== this.esProduccion ||
        !cancelada.cancel_at_period_end
      )
        throw this.cambioInconsistente();
      return;
    }
    const [partida] = remota.items?.data ?? [];
    const finPagado = (fin?.getTime() ?? 0) / 1000;
    if (!partida || partida.current_period_end !== finPagado || !finPagado)
      throw this.cambioInconsistente();
    const programa = pendiente
      ? await this.programaParaCambio(remota, pendiente, anterior)
      : await this.pedir(() => this.stripe.subscriptionSchedules.retrieve(idPrograma));
    this.comprobarPrograma(programa, remota, idPrograma);
    if (!pendiente && !this.programaAnterior(programa, remota, anterior))
      throw this.cambioInconsistente();
    const actual = this.faseActual(programa, partida.price.id, finPagado);
    if (
      programa.end_behavior === 'cancel' &&
      programa.phases.every((fase) => fase.start_date < finPagado)
    )
      return;
    const cancelado = await this.pedir(() =>
      this.stripe.subscriptionSchedules.update(
        programa.id,
        {
          end_behavior: 'cancel',
          proration_behavior: 'none',
          phases: [
            {
              start_date: actual.start_date,
              end_date: finPagado,
              items: [{ price: partida.price.id, quantity: 1 }],
              proration_behavior: 'none',
            },
          ],
        },
        { idempotencyKey: `nucleo:cambio:cancelar:${programa.id}:${finPagado}` },
      ),
    );
    this.comprobarPrograma(cancelado, remota, idPrograma);
    this.faseActual(cancelado, partida.price.id, finPagado);
    if (
      cancelado.end_behavior !== 'cancel' ||
      cancelado.phases.some((fase) => fase.start_date >= finPagado)
    )
      throw this.cambioInconsistente();
  }

  private async suscripcionDelIntento(intento: IntentoPagoStripe) {
    if (!intento.suscripcion_externa || !intento.cliente_externo) throw this.cambioInconsistente();
    const remota = await this.suscripcion(intento.suscripcion_externa);
    if (
      remota.id !== intento.suscripcion_externa ||
      remota.livemode !== this.esProduccion ||
      referencia(remota.customer) !== intento.cliente_externo ||
      remota.metadata.nucleo_empresa !== intento.empresa_id ||
      remota.metadata.nucleo_intento !== intento.id
    )
      throw this.cambioInconsistente();
    return remota;
  }

  private async programaParaCambio(
    remota: Stripe.Subscription,
    cambio: CambioStripe,
    anterior: CambioStripe | null,
  ) {
    const idPrograma = referencia(remota.schedule);
    if (idPrograma) {
      const programa = await this.pedir(() =>
        this.stripe.subscriptionSchedules.retrieve(idPrograma),
      );
      this.comprobarPrograma(programa, remota, idPrograma);
      if (
        programa.metadata?.nucleo_cambio === cambio.id ||
        this.programaAnterior(programa, remota, anterior)
      )
        return programa;
      if (Object.keys(programa.metadata ?? {}).length > 0) throw this.cambioInconsistente();
    }
    // La misma clave permite reconocer una programación creada antes de perder la respuesta.
    const creado = await this.pedir(() =>
      this.stripe.subscriptionSchedules.create(
        { from_subscription: remota.id },
        { idempotencyKey: `nucleo:cambio:crear:${cambio.id}` },
      ),
    );
    this.comprobarPrograma(creado, remota, idPrograma ?? creado.id);
    return creado;
  }

  private programaAnterior(
    programa: Stripe.SubscriptionSchedule,
    remota: Stripe.Subscription,
    anterior: CambioStripe | null,
  ) {
    return (
      anterior &&
      programa.metadata?.nucleo_cambio === anterior.id &&
      (anterior.programa_externo === programa.id ||
        (anterior.programa_externo === null && remota.metadata.nucleo_cambio === anterior.id))
    );
  }

  private comprobarPrograma(
    programa: Stripe.SubscriptionSchedule,
    remota: Stripe.Subscription,
    id: string,
  ) {
    if (
      programa.id !== id ||
      programa.livemode !== this.esProduccion ||
      programa.status !== 'active' ||
      referencia(programa.subscription) !== remota.id ||
      referencia(programa.customer) !== referencia(remota.customer)
    )
      throw this.cambioInconsistente();
  }

  private faseActual(programa: Stripe.SubscriptionSchedule, precio: string, fin: number) {
    const actual = programa.phases.find(
      (fase) => fase.start_date === programa.current_phase?.start_date,
    );
    if (!actual || !this.faseSimple(actual, precio) || actual.end_date !== fin)
      throw this.cambioInconsistente();
    return actual;
  }

  private comprobarFaseFutura(
    programa: Stripe.SubscriptionSchedule,
    fin: number,
    precio: string,
    metadata: Stripe.Metadata,
  ) {
    const futuras = programa.phases.filter((fase) => fase.start_date >= fin);
    const [siguiente] = futuras;
    const coincide = (datos: Stripe.Metadata | null) =>
      ['nucleo_empresa', 'nucleo_intento', 'nucleo_cambio'].every(
        (llave) => datos?.[llave] === metadata[llave],
      );
    if (
      programa.end_behavior !== 'release' ||
      !coincide(programa.metadata) ||
      futuras.length !== 1 ||
      !siguiente ||
      siguiente.start_date !== fin ||
      siguiente.end_date <= fin ||
      !this.faseSimple(siguiente, precio) ||
      !coincide(siguiente.metadata) ||
      siguiente.proration_behavior !== 'none'
    )
      throw this.cambioInconsistente();
  }

  private faseSimple(fase: Stripe.SubscriptionSchedule.Phase, precio: string) {
    const [partida] = fase.items;
    return (
      fase.items.length === 1 &&
      partida?.quantity === 1 &&
      referencia(partida.price) === precio &&
      !fase.discounts.length &&
      !partida.discounts.length &&
      !fase.add_invoice_items.length &&
      !fase.trial_end
    );
  }

  private cambioInconsistente() {
    return new ProblemException(
      409,
      'ESTADO_INVALIDO',
      'El cambio de Stripe requiere conciliación.',
    );
  }

  private pendiente() {
    return new ProblemException(
      409,
      'ESTADO_INVALIDO',
      'El pago está por confirmarse. Vuelve a consultar el plan o solicita una revisión.',
    );
  }

  private async pedir<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch {
      throw new ServiceUnavailableException('No se pudo conectar con Stripe.');
    }
  }
}
