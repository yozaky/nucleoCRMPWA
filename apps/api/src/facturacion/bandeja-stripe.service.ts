import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ProblemException } from '../common/problem-details.filter.js';
import { PrismaService } from '../common/prisma.js';
import { StripeService } from './stripe.service.js';

const objetoStripe = (prefijo: string) =>
  z.string().regex(new RegExp('^' + prefijo + '[a-zA-Z0-9_]{1,128}$'));

const idEvento = objetoStripe('evt_');
const entradaEvento = z.discriminatedUnion('tipo', [
  z.strictObject({
    id: idEvento,
    tipo: z.enum(['invoice.payment_succeeded', 'invoice.payment_failed']),
    referencia: objetoStripe('in_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.literal('checkout.session.expired'),
    referencia: objetoStripe('cs_(?:test|live)_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.enum(['customer.subscription.updated', 'customer.subscription.deleted']),
    referencia: objetoStripe('sub_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.literal('charge.refunded'),
    referencia: objetoStripe('ch_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.literal('customer.updated'),
    referencia: objetoStripe('cus_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.enum(['refund.created', 'refund.updated']),
    referencia: objetoStripe('re_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.literal('charge.dispute.closed'),
    referencia: objetoStripe('du_'),
  }),
]);

export type EventoStripeReclamado = z.infer<typeof entradaEvento> & { llave: string };

@Injectable()
export class BandejaStripeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  async registrar(id: string, tipo: string, referencia: string | undefined): Promise<void> {
    const entrada = entradaEvento.safeParse({ id, tipo, referencia });
    if (!entrada.success)
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    const evento = entrada.data;
    const [fila] = await this.prisma.cliente.$queryRaw<{ pendiente: boolean | null }[]>`
      SELECT nucleo_jobs.registrar_evento_stripe(${evento.id}, ${evento.tipo}, ${evento.referencia}, ${this.stripe.esProduccion}) AS pendiente
    `;
    if (typeof fila?.pendiente !== 'boolean')
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
  }

  async reclamar(): Promise<EventoStripeReclamado | undefined> {
    const [evento] = await this.prisma.cliente.$queryRaw<EventoStripeReclamado[]>`
      SELECT id, tipo, referencia, llave FROM nucleo_jobs.reclamar_evento_stripe(${this.stripe.esProduccion})
    `;
    return evento;
  }

  async resolver(evento: EventoStripeReclamado, aplicado: boolean): Promise<boolean> {
    const [fila] = await this.prisma.cliente.$queryRaw<{ resuelto: boolean }[]>`
      SELECT nucleo_jobs.resolver_evento_stripe(${evento.id}, ${evento.llave}::uuid, ${aplicado}) AS resuelto
    `;
    return fila?.resuelto === true;
  }
}
