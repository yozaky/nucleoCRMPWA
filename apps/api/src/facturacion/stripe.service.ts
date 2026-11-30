import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { enlaceCheckoutSchema } from 'shared';
import type { EntornoApi } from '../config/entorno.js';
import { ProblemException } from '../common/problem-details.filter.js';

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

@Injectable()
export class StripeService {
  private readonly api: Stripe | undefined;
  readonly oferta: OfertaStripe | undefined;

  constructor(private readonly entorno: ConfigService<EntornoApi, true>) {
    const clave = entorno.get('STRIPE_API_KEY', { infer: true });
    const precio = entorno.get('STRIPE_INICIO_PRECIO_ID', { infer: true });
    const monto = entorno.get('STRIPE_INICIO_MONTO_CENTAVOS', { infer: true });
    if (clave && precio && monto) {
      this.api = new Stripe(clave, { timeout: 5000, maxNetworkRetries: 0 });
      this.oferta = { precio_externo: precio, monto_centavos: Number(monto) };
    }
  }

  private get stripe(): Stripe {
    if (!this.api) throw new ProblemException(404, 'NO_ENCONTRADO', 'El pago no está disponible.');
    return this.api;
  }

  get altasPermitidas(): boolean {
    return this.entorno.get('STRIPE_NUEVAS_ALTAS', { infer: true }) !== false;
  }

  get diasDeGracia(): number {
    return this.entorno.get('STRIPE_GRACIA_DIAS', { infer: true }) ?? 7;
  }

  verificar(cuerpo: unknown, firma: string | undefined) {
    const stripe = this.stripe;
    const secreto = this.entorno.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    if (!secreto || typeof firma !== 'string' || firma.length > 4096 || !Buffer.isBuffer(cuerpo))
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    try {
      const evento = stripe.webhooks.constructEvent(cuerpo, firma, secreto);
      if (evento.livemode !== false || evento.account) throw new Error();
      return evento;
    } catch {
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    }
  }

  async verificarPrecio(oferta: OfertaStripe) {
    const precio = await this.pedir(() => this.stripe.prices.retrieve(oferta.precio_externo));
    if (
      precio.livemode ||
      !precio.active ||
      precio.currency !== 'mxn' ||
      precio.unit_amount !== oferta.monto_centavos ||
      precio.billing_scheme !== 'per_unit' ||
      precio.recurring?.interval !== 'month' ||
      precio.recurring.interval_count !== 1 ||
      precio.recurring.usage_type !== 'licensed'
    ) {
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El precio de prueba requiere revisión.');
    }
  }

  async abrir(intento: IntentoCheckout) {
    const stripe = this.stripe;
    let checkout: Stripe.Checkout.Session;
    const referencia = intento.checkout_externo;
    if (referencia) {
      checkout = await this.checkout(referencia);
    } else {
      const expira = Math.floor(intento.creado_en.getTime() / 1000) + 7200;
      if (expira - Date.now() / 1000 < 1860) throw this.pendiente();
      const destino = new URL('/ajustes/plan', this.entorno.get('APP_ORIGIN', { infer: true }));
      const metadata = { nucleo_empresa: intento.empresa_id, nucleo_intento: intento.id };
      checkout = await this.pedir(() =>
        stripe.checkout.sessions.create(
          {
            mode: 'subscription',
            allowed_payment_method_types: ['card'],
            adaptive_pricing: { enabled: false },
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
      checkout.livemode ||
      checkout.client_reference_id !== intento.id ||
      checkout.mode !== 'subscription' ||
      checkout.currency !== 'mxn' ||
      checkout.amount_total !== intento.monto_centavos
    ) {
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El pago de prueba requiere revisión.');
    }
    const enlace = enlaceCheckoutSchema.safeParse({ url: checkout.url });
    if (checkout.status !== 'open' || !enlace.success) throw this.pendiente();
    return { id: checkout.id, enlace: enlace.data };
  }

  factura(id: string) {
    return this.pedir(() => this.stripe.invoices.retrieve(id));
  }

  checkout(id: string) {
    return this.pedir(() => this.stripe.checkout.sessions.retrieve(id));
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

  cancelarRenovacion(id: string) {
    return this.pedir(() => this.stripe.subscriptions.update(id, { cancel_at_period_end: true }));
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
