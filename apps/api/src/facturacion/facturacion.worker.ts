import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { FacturacionService } from './facturacion.service.js';
import { StripeService } from './stripe.service.js';

const colaStripe = 'stripe_procesar';
const intervaloSegundos = 10;

@Injectable()
export class FacturacionWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FacturacionWorker.name);
  private activo = false;
  private pulso: ReturnType<typeof setTimeout> | undefined;
  private publicacion: Promise<void> | undefined;

  constructor(
    private readonly colas: ColaJobsService,
    private readonly facturacion: FacturacionService,
    private readonly stripe: StripeService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.stripe.habilitado) return;
    const cola = await this.colas.obtener(true);
    await cola.work(colaStripe, { batchSize: 1, pollingIntervalSeconds: 2 }, async () => {
      try {
        await this.facturacion.procesarBandeja();
      } catch {
        throw new Error('No se pudo completar la revisión de eventos de Stripe.');
      }
    });
    this.activo = true;
    this.publicacion = this.publicar();
  }

  private async publicar(): Promise<void> {
    try {
      const cola = await this.colas.obtener(true);
      await cola.send(colaStripe, {}, { singletonSeconds: intervaloSegundos });
    } catch {
      this.logger.warn('No se pudo programar la revisión de Stripe. Se reintentará.');
    } finally {
      if (this.activo) {
        this.pulso = setTimeout(() => {
          this.publicacion = this.publicar();
        }, intervaloSegundos * 1000);
        this.pulso.unref();
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.activo = false;
    if (this.pulso) clearTimeout(this.pulso);
    await this.publicacion;
  }
}
