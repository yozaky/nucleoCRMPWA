import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ProblemException } from '../common/problem-details.filter.js';
import { PrismaService } from '../common/prisma.js';

const objetoStripe = (prefijo: string) =>
  z.string().regex(new RegExp('^' + prefijo + '[a-zA-Z0-9_]{1,128}$'));

const idEvento = objetoStripe('evt_');
const entradaEvento = z.discriminatedUnion('tipo', [
  z.strictObject({
    id: idEvento,
    tipo: z.literal('invoice.payment_succeeded'),
    referencia: objetoStripe('in_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.literal('checkout.session.expired'),
    referencia: objetoStripe('cs_test_'),
  }),
  z.strictObject({
    id: idEvento,
    tipo: z.enum(['customer.subscription.updated', 'customer.subscription.deleted']),
    referencia: objetoStripe('sub_'),
  }),
]);

@Injectable()
export class BandejaStripeService {
  constructor(private readonly prisma: PrismaService) {}

  async registrar(id: string, tipo: string, referencia: string | undefined): Promise<boolean> {
    const entrada = entradaEvento.safeParse({ id, tipo, referencia });
    if (!entrada.success)
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    const evento = entrada.data;
    const [fila] = await this.prisma.cliente.$queryRaw<{ pendiente: boolean | null }[]>`
      SELECT nucleo_jobs.registrar_evento_stripe(${evento.id}, ${evento.tipo}, ${evento.referencia}) AS pendiente
    `;
    if (typeof fila?.pendiente !== 'boolean')
      throw new ProblemException(400, 'VALIDACION', 'El evento de pago no es válido.');
    return fila.pendiente;
  }

  async completar(id: string): Promise<void> {
    await this.prisma.cliente.$queryRaw`SELECT nucleo_jobs.completar_evento_stripe(${id})`;
  }
}
